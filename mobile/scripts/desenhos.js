// The icons in which WhatsApp's iPhone app is not like Phosphor, drawn here after it: how far a message got, what is in the
// bar where one writes, and what its "+" shows. Each is in a square of 24. `fill` is painted, and `line` is drawn with a
// round pen as wide as `width`.

/** The ticks and the clock are drawn in points: `box` is the size they are shown at beside the time. */
const TICK = 1.35

module.exports = {
  'tick-sent-rounded': { box: 12, line: 'M0.9 6.1L3.85 9.2L10.5 0.9', width: TICK },
  'tick-twice-rounded': {
    box: 16,
    line: 'M0.9 8.1L3.85 11.2L10.5 2.9M7 10.05L8.1 11.2L14.75 2.9',
    width: TICK
  },
  'tick-wait-rounded': {
    box: 12,
    line: 'M6 0.9A5.1 5.1 0 1 0 6 11.1A5.1 5.1 0 1 0 6 0.9ZM6 3.2V6.2L8 7.4',
    width: 1.1
  },

  // The page of a sticker, whose corner turns.
  'mood-outline-rounded': {
    line:
      'M3.4 10A6.6 6.6 0 0 1 10 3.4H14A6.6 6.6 0 0 1 20.6 10V11.6C20.6 12.9 20.1 14.1 19.2 15L15 19.2C14.1 20.1 12.9 20.6 11.6 20.6H10A6.6 6.6 0 0 1 3.4 14Z' +
      'M12.4 20.5V17.6A5.2 5.2 0 0 1 17.6 12.4H20.5',
    width: 1.6
  },
  'photo-camera-outline-rounded': {
    line:
      'M3.9 6.4H6.9C7.4 6.4 7.8 6.2 8.1 5.8L9 4.6C9.4 4 10 3.7 10.7 3.7H13.3C14 3.7 14.6 4 15 4.6L15.9 5.8C16.2 6.2 16.6 6.4 17.1 6.4H20.1A1.9 1.9 0 0 1 22 8.3V18.1A1.9 1.9 0 0 1 20.1 20H3.9A1.9 1.9 0 0 1 2 18.1V8.3A1.9 1.9 0 0 1 3.9 6.4Z' +
      'M12 8.7A4.1 4.1 0 1 0 12 16.9A4.1 4.1 0 1 0 12 8.7Z',
    fill: 'M18.4 8.4A1.15 1.15 0 1 0 18.4 10.7A1.15 1.15 0 1 0 18.4 8.4Z',
    width: 1.6
  },
  'mic-rounded': {
    fill: 'M12 2.2A3.6 3.6 0 0 1 15.6 5.8V11.4A3.6 3.6 0 0 1 8.4 11.4V5.8A3.6 3.6 0 0 1 12 2.2Z',
    line: 'M5.6 10.9V11.3A6.4 6.4 0 0 0 18.4 11.3V10.9M12 17.8V21.2',
    width: 1.7
  },
  'send-rounded': {
    fill: 'M4.3 4.6L20.8 12L4.3 19.4V14L13 12L4.3 10Z',
    line: 'M4.3 4.6L20.8 12L4.3 19.4V14L13 12L4.3 10Z',
    width: 1.3
  },
  'content-copy-outline-rounded': {
    line:
      'M6 7.6H10.4L15 12.2V19.2A1.8 1.8 0 0 1 13.2 21H6A1.8 1.8 0 0 1 4.2 19.2V9.4A1.8 1.8 0 0 1 6 7.6ZM10.2 7.8V11A1.4 1.4 0 0 0 11.6 12.4H14.8' +
      'M9 7.4V4.8A1.8 1.8 0 0 1 10.8 3H15.2L19.8 7.6V14.6A1.8 1.8 0 0 1 18 16.4H15.2M15 3.2V6.4A1.4 1.4 0 0 0 16.4 7.8H19.6',
    width: 1.5
  },
  'delete-outline-rounded': {
    line: 'M4 6.2H20M9 6V4.7A1.7 1.7 0 0 1 10.7 3H13.3A1.7 1.7 0 0 1 15 4.7V6M5.7 6.4L6.6 19.1A2 2 0 0 0 8.6 21H15.4A2 2 0 0 0 17.4 19.1L18.3 6.4M9.5 9.8L9.8 17.4M12 9.8V17.4M14.5 9.8L14.2 17.4',
    width: 1.5
  },

  'reply-rounded': {
    line: 'M10 5.2L3.2 11.4L10 17.6V14C14.6 14 18 15.2 20.7 19C20.7 13 16.6 9 10 8.8Z',
    width: 1.5
  },
  'forward-rounded': {
    line: 'M14 5.2L20.8 11.4L14 17.6V14C9.4 14 6 15.2 3.3 19C3.3 13 7.4 9 14 8.8Z',
    width: 1.5
  },
  // The arrow of who pulls a bubble to answer it.
  'reply-fill-rounded': {
    fill: 'M10 5.2L3.2 11.4L10 17.6V14C14.6 14 18 15.2 20.7 19C20.7 13 16.6 9 10 8.8Z',
    line: 'M10 5.2L3.2 11.4L10 17.6V14C14.6 14 18 15.2 20.7 19C20.7 13 16.6 9 10 8.8Z',
    width: 1.5
  },

  // Before the time of a message that came from another conversation.
  'forward-fill-rounded': {
    fill: 'M14 5.2L20.8 11.4L14 17.6V14C9.4 14 6 15.2 3.3 19C3.3 13 7.4 9 14 8.8Z',
    line: 'M14 5.2L20.8 11.4L14 17.6V14C9.4 14 6 15.2 3.3 19C3.3 13 7.4 9 14 8.8Z',
    width: 1.5
  },

  // Over a video, before how long it is.
  'videocam-rounded': {
    fill: 'M5 6H13.6A2.4 2.4 0 0 1 16 8.4V15.6A2.4 2.4 0 0 1 13.6 18H5A2.4 2.4 0 0 1 2.6 15.6V8.4A2.4 2.4 0 0 1 5 6ZM17.4 10.6L20.6 7.9A0.6 0.6 0 0 1 21.6 8.4V15.6A0.6 0.6 0 0 1 20.6 16.1L17.4 13.4Z'
  },
  'photo-library-rounded': {
    fill:
      'M4 3H13.6A2 2 0 0 1 15.6 5V6.1H8A2.9 2.9 0 0 0 5.1 9V14.6H4A2 2 0 0 1 2 12.6V5A2 2 0 0 1 4 3Z' +
      'M8.4 7.4H20A2.1 2.1 0 0 1 22.1 9.5V18.9A2.1 2.1 0 0 1 20 21H8.4A2.1 2.1 0 0 1 6.3 18.9V9.5A2.1 2.1 0 0 1 8.4 7.4Z' +
      'M11.1 10.2A1.5 1.5 0 0 0 11.1 13.2A1.5 1.5 0 0 0 11.1 10.2Z' +
      'M8.1 18.4V19.2H20.3V17.4L16.6 13.6L13 17.1L11 15.6Z'
  },
  'photo-camera-rounded': {
    fill:
      'M3.8 6H6.7C7.2 6 7.6 5.8 7.9 5.4L8.8 4.2C9.2 3.6 9.9 3.3 10.6 3.3H13.4C14.1 3.3 14.8 3.6 15.2 4.2L16.1 5.4C16.4 5.8 16.8 6 17.3 6H20.2A2.2 2.2 0 0 1 22.4 8.2V18.5A2.2 2.2 0 0 1 20.2 20.7H3.8A2.2 2.2 0 0 1 1.6 18.5V8.2A2.2 2.2 0 0 1 3.8 6Z' +
      'M12 8.3A4.8 4.8 0 0 0 12 17.9A4.8 4.8 0 0 0 12 8.3Z' +
      'M12 9.8A3.3 3.3 0 1 1 12 16.4A3.3 3.3 0 1 1 12 9.8Z' +
      'M18.9 8.3A1.05 1.05 0 0 0 18.9 10.4A1.05 1.05 0 0 0 18.9 8.3Z'
  },
  'draft-rounded': {
    fill:
      'M6.6 2.2H12.2V7.6A2.2 2.2 0 0 0 14.4 9.8H19.8V19.6A2.2 2.2 0 0 1 17.6 21.8H6.6A2.2 2.2 0 0 1 4.4 19.6V4.4A2.2 2.2 0 0 1 6.6 2.2Z' +
      'M13.7 2.6L19.4 8.3H14.7A1 1 0 0 1 13.7 7.3Z'
  }
}
