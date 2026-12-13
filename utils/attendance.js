var PUNCHES = [
  { key: 'morningIn', label: '上午上班' },
  { key: 'morningOut', label: '上午下班' },
  { key: 'afternoonIn', label: '下午上班' },
  { key: 'afternoonOut', label: '下午下班' },
]

var DEFAULT_RANGES = [
  { key: 'morning', label: '上午可打卡', start: '07:00', end: '13:00' },
  { key: 'afternoon', label: '下午可打卡', start: '13:00', end: '20:00' },
]

var RANGE_TYPES = {
  morning: ['morningIn', 'morningOut'],
  afternoon: ['afternoonIn', 'afternoonOut'],
}

function pad(value) {
  return value < 10 ? '0' + value : '' + value
}

function formatDate(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

function formatTime(date) {
  return pad(date.getHours()) + ':' + pad(date.getMinutes())
}

function getNextPunch(record) {
  if (!record) return PUNCHES[0]
  for (var i = 0; i < PUNCHES.length; i++) {
    if (!record[PUNCHES[i].key]) return PUNCHES[i]
  }
  return null
}

function toMinutes(time) {
  if (!time || time.indexOf(':') < 0) return 0
  var parts = time.split(':')
  return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10)
}

function getDurationMinutes(start, end) {
  if (!start || !end) return 0
  var minutes = toMinutes(end) - toMinutes(start)
  return minutes > 0 ? minutes : 0
}

function formatMinutes(minutes) {
  if (minutes === 0) return '0分钟'
  var hours = Math.floor(minutes / 60)
  var rest = minutes % 60
  return hours + '小时' + (rest ? rest + '分' : '')
}

function formatDuration(start, end) {
  if (!start || !end) return '--'
  return formatMinutes(getDurationMinutes(start, end))
}

function getTotalDuration(record) {
  var morningDone = !!(record.morningIn && record.morningOut)
  var afternoonDone = !!(record.afternoonIn && record.afternoonOut)
  if (!morningDone && !afternoonDone) return '--'
  var minutes = getDurationMinutes(record.morningIn, record.morningOut)
    + getDurationMinutes(record.afternoonIn, record.afternoonOut)
  return formatMinutes(minutes)
}

function rangesOf(rule) {
  return (rule && rule.ranges && rule.ranges.length) ? rule.ranges : DEFAULT_RANGES
}

function inRange(time, range, isMorning) {
  if (!range || !range.start || !range.end) return false
  return time >= range.start && (isMorning ? time < range.end : time <= range.end)
}

function allowedTypes(rule, time) {
  var ranges = rangesOf(rule)
  var allowed = []
  ranges.forEach(function (range) {
    var isMorning = range.key === 'morning'
    if (inRange(time, range, isMorning)) {
      allowed = allowed.concat(RANGE_TYPES[range.key] || [])
    }
  })
  return allowed
}

function formatRanges(rule) {
  return rangesOf(rule).map(function (range) {
    return range.label + ' ' + range.start + '-' + range.end
  }).join(' · ')
}

module.exports = {
  PUNCHES: PUNCHES,
  DEFAULT_RANGES: DEFAULT_RANGES,
  formatDate: formatDate,
  formatTime: formatTime,
  getNextPunch: getNextPunch,
  formatDuration: formatDuration,
  getTotalDuration: getTotalDuration,
  allowedTypes: allowedTypes,
  formatRanges: formatRanges,
}
