package whatsapp

// failureTexts are the texts that explain Meta's refusals of a message, by error code:
// https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes
var failureTexts = map[int]string{}

func init() {
	for text, codes := range map[string][]int{
		"accessRefused":       {3, 10, 190, 200, 131005},
		"accountRestricted":   {368, 130497, 131031, 131037},
		"blockedByContact":    {130403},
		"fileRefused":         {131051, 131053},
		"marketingHeld":       {130472, 131049, 131066},
		"marketingRefused":    {131050},
		"notSent":             {1, 2, 131000, 131016, 131057, 133004},
		"numberNotRegistered": {131045, 133010},
		"paymentPending":      {131042},
		"sameNumber":          {131021},
		"templateMissing":     {132001},
		"templatePaused":      {132007, 132015, 132016},
		"templateValues":      {132000, 132005, 132012, 132018},
		"tooMany":             {4, 80007, 130429, 131048, 131056, 131064},
		"undeliverable":       {131026},
		"windowClosed":        {131047},
	} {
		for _, code := range codes {
			failureTexts[code] = "conversation.whatsapp.error." + text
		}
	}
}

// FailureText is the key of the text that explains a refusal of Meta, or empty when its code has none.
func FailureText(code int) string {
	return failureTexts[code]
}
