package sla

import (
	"encoding/json"
	"fmt"
	"regexp"
	"time"

	"github.com/abhinavxd/libredesk/internal/business_hours/models"
)

var (
	ErrInvalidSLADuration = fmt.Errorf("invalid SLA duration")
	ErrMaxIterations      = fmt.Errorf("sla: exceeded maximum iterations - check configuration")
	ErrInvalidTime        = fmt.Errorf("invalid time")
)

// CalculateDeadline computes the SLA deadline from a start time and SLA duration in minutes
// considering the provided holidays, working hours, and time zone.
func (m *Manager) CalculateDeadline(start time.Time, slaMinutes int, businessHours models.BusinessHours, timeZone string) (time.Time, error) {
	if slaMinutes <= 0 {
		return time.Time{}, ErrInvalidSLADuration
	}

	// If business is always open, return the deadline as the start time plus the SLA duration.
	if businessHours.IsAlwaysOpen {
		return start.Add(time.Duration(slaMinutes) * time.Minute), nil
	}

	// Load the specified time zone.
	loc, err := time.LoadLocation(timeZone)
	if err != nil {
		return time.Time{}, fmt.Errorf("invalid time zone %s: %v", timeZone, err)
	}

	// Convert start time to the specified time zone.
	currentTime := start.In(loc)
	remainingMinutes := slaMinutes
	maxIterations := ((slaMinutes+59)/60)*24 + 1

	// Unmarshal working hours.
	var workingHours map[string]models.WorkingHours
	if err := json.Unmarshal(businessHours.Hours, &workingHours); err != nil {
		return time.Time{}, fmt.Errorf("could not unmarshal working hours for SLA deadline calcuation: %v", err)
	}

	// Unmarshal holidays.
	var holidays = []models.Holiday{}
	if len(businessHours.Holidays) > 0 {
		if err := json.Unmarshal(businessHours.Holidays, &holidays); err != nil {
			return time.Time{}, fmt.Errorf("could not unmarshal holidays for SLA deadline calcuation: %v", err)
		}
	}

	// Create a map of holidays.
	holidaysMap := make(map[string]struct{})
	for _, holiday := range holidays {
		holidaysMap[holiday.Date] = struct{}{}
	}

	iterations := 0
	for remainingMinutes > 0 {
		iterations++
		if iterations > maxIterations {
			return time.Time{}, ErrMaxIterations
		}

		shifts, err := openShifts(currentTime, workingHours, holidaysMap, loc)
		if err != nil {
			return time.Time{}, err
		}
		for _, shift := range shifts {
			// Adjust to start of work if current time is before it.
			if currentTime.Before(shift.open) {
				currentTime = shift.open
			}

			// Deduct minutes worked in this shift from remaining SLA time.
			workMinutesLeft := int(shift.close.Sub(currentTime).Minutes())
			if workMinutesLeft <= 0 {
				continue
			}
			if workMinutesLeft >= remainingMinutes {
				return currentTime.Add(time.Duration(remainingMinutes) * time.Minute), nil
			}
			remainingMinutes -= workMinutesLeft
		}

		currentTime = nextDay(currentTime, loc)
	}

	return currentTime, nil
}

type shift struct{ open, close time.Time }

// openShifts returns when the office is open on the given day, a holiday being closed from midnight to midnight.
// Hours that close before they open go through the night: the rest of them belongs to the next day.
func openShifts(day time.Time, workingHours map[string]models.WorkingHours, holidays map[string]struct{}, loc *time.Location) ([]shift, error) {
	if _, isHoliday := holidays[day.Format(time.DateOnly)]; isHoliday {
		return nil, nil
	}
	var shifts []shift

	midnight := time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, loc)
	yesterday := time.Date(day.Year(), day.Month(), day.Day()-1, 0, 0, 0, 0, loc)
	_, wasHoliday := holidays[yesterday.Format(time.DateOnly)]
	if hours, exists := workingHours[yesterday.Weekday().String()]; exists && !wasHoliday && hours.Close < hours.Open {
		endOfWork, err := parseTime(day, hours.Close, loc)
		if err != nil {
			return nil, fmt.Errorf("invalid close time %s for %s: %v", hours.Close, yesterday.Weekday(), err)
		}
		shifts = append(shifts, shift{midnight, endOfWork})
	}

	hours, exists := workingHours[day.Weekday().String()]
	if !exists {
		return shifts, nil
	}
	startOfWork, err := parseTime(day, hours.Open, loc)
	if err != nil {
		return nil, fmt.Errorf("invalid open time %s for %s: %v", hours.Open, day.Weekday(), err)
	}
	endOfWork, err := parseTime(day, hours.Close, loc)
	if err != nil {
		return nil, fmt.Errorf("invalid close time %s for %s: %v", hours.Close, day.Weekday(), err)
	}
	if endOfWork.Before(startOfWork) {
		endOfWork = nextDay(day, loc)
	}
	return append(shifts, shift{startOfWork, endOfWork}), nil
}

// nextDay advances the time to the start of the next day in the specified time zone.
func nextDay(t time.Time, loc *time.Location) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day()+1, 0, 0, 0, 0, loc)
}

// parseTime parses a time string in "HH:MM" format and returns a time.Time object for the given date and location.
func parseTime(date time.Time, timeStr string, loc *time.Location) (time.Time, error) {
	// Validate timeStr is in "HH:MM" format.
	matched, err := regexp.MatchString(`^(?:[01]\d|2[0-3]):[0-5]\d$`, timeStr)
	if err != nil {
		return time.Time{}, fmt.Errorf("could not validate time string %s: %v", timeStr, err)
	}
	if !matched {
		return time.Time{}, ErrInvalidTime
	}

	parsedTime, err := time.ParseInLocation("15:04", timeStr, loc)
	if err != nil {
		return time.Time{}, err
	}
	return time.Date(date.Year(), date.Month(), date.Day(), parsedTime.Hour(), parsedTime.Minute(), 0, 0, loc), nil
}
