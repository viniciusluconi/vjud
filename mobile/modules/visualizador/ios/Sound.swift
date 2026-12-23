import AVFAudio

/// How long a sound is and how loud it gets, for the bars of its player. It is measured as the web does.
enum Sound {
  /// Reading one sample in so many is plenty for a few bars and keeps a long recording quick.
  private static let step = 16

  static func read(_ file: URL, bars: Int) throws -> [String: Any] {
    let audio = try AVAudioFile(forReading: file)
    let part = max(audio.length / AVAudioFramePosition(max(bars, 1)), 1)
    var levels: [Double] = []
    if let buffer = AVAudioPCMBuffer(pcmFormat: audio.processingFormat, frameCapacity: 32_768) {
      for bar in 0..<AVAudioFramePosition(bars) {
        levels.append(try loudness(of: audio, until: min((bar + 1) * part, audio.length), using: buffer))
      }
    }
    let loudest = levels.max() ?? 0
    return [
      "seconds": Double(audio.length) / audio.processingFormat.sampleRate,
      "levels": levels.map { loudest > 0 ? $0 / loudest : 0 },
    ]
  }

  private static func loudness(
    of audio: AVAudioFile,
    until end: AVAudioFramePosition,
    using buffer: AVAudioPCMBuffer
  ) throws -> Double {
    var sum = 0.0
    var count = 0.0
    while audio.framePosition < end {
      let left = min(end - audio.framePosition, AVAudioFramePosition(buffer.frameCapacity))
      try audio.read(into: buffer, frameCount: AVAudioFrameCount(left))
      guard buffer.frameLength > 0, let samples = buffer.floatChannelData?[0] else { break }
      for index in stride(from: 0, to: Int(buffer.frameLength), by: step) {
        let sample = Double(samples[index])
        sum += sample * sample
        count += 1
      }
    }
    return count > 0 ? (sum / count).squareRoot() : 0
  }
}
