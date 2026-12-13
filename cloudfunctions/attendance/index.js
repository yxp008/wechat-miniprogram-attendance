const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const RECORDS = 'attendance_records'
const ADMINS = 'admins'
const EMPLOYEES = 'employees'
const RULES = 'attendance_rules'

const PUNCHES = [
  { key: 'morningIn', label: '上午上班', start: '07:50', end: '08:10' },
  { key: 'morningOut', label: '上午下班', start: '12:00', end: '12:10' },
  { key: 'afternoonIn', label: '下午上班', start: '13:30', end: '13:50' },
  { key: 'afternoonOut', label: '下午下班', start: '18:00', end: '18:10' },
]

const STATUS_FIELDS = {
  morningIn: 'morningInStatus',
  morningOut: 'morningOutStatus',
  afternoonIn: 'afternoonInStatus',
  afternoonOut: 'afternoonOutStatus',
}

const RANGE_DEFAULTS = [
  { key: 'morning', label: '上午可打卡', start: '07:00', end: '13:00' },
  { key: 'afternoon', label: '下午可打卡', start: '13:00', end: '20:00' },
]

const RANGE_TYPES = {
  morning: ['morningIn', 'morningOut'],
  afternoon: ['afternoonIn', 'afternoonOut'],
}

function punchStatus(type, time, period) {
  if (!period || !period.start || !period.end) return '正常'
  const isStart = type.indexOf('In') >= 0
  if (isStart) {
    if (time > period.end) return '迟到'
    if (time < period.start) return '提前'
    return '正常'
  }
  if (time < period.start) return '早退'
  if (time > period.end) return '加班'
  return '正常'
}

const SETUP_ACTIONS = [
  'login', 'adminInit', 'adminSaveRule', 'adminAddEmployee', 'adminRemoveEmployee', 'bindEmployee',
]

function pad(value) {
  return value < 10 ? '0' + value : '' + value
}

function nowParts() {
  const d = new Date(Date.now() + 8 * 3600 * 1000)
  return {
    date: d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()),
    time: pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()),
  }
}

function inRange(time, range, isMorning) {
  if (!range || !range.start || !range.end) return false
  return time >= range.start && (isMorning ? time < range.end : time <= range.end)
}

function allowedTypes(rule, time) {
  const ranges = rule.ranges || []
  let allowed = []
  ranges.forEach(function (range) {
    const isMorning = range.key === 'morning'
    if (inRange(time, range, isMorning)) {
      allowed = allowed.concat(RANGE_TYPES[range.key] || [])
    }
  })
  return allowed
}

function rangeForType(rule, type) {
  const key = type.indexOf('morning') === 0 ? 'morning' : 'afternoon'
  const ranges = rule.ranges || []
  return ranges.find(function (item) { return item.key === key }) || null
}

function defaultRule() {
  return {
    periods: PUNCHES.map(function (item) {
      return { key: item.key, label: item.label, start: item.start, end: item.end }
    }),
    ranges: RANGE_DEFAULTS.map(function (item) {
      return { key: item.key, label: item.label, start: item.start, end: item.end }
    }),
    location: null,
    radius: 200,
  }
}

function emptyRecord(date, openid) {
  return {
    _openid: openid,
    date: date,
    morningIn: '',
    morningOut: '',
    afternoonIn: '',
    afternoonOut: '',
    morningInStatus: '',
    morningOutStatus: '',
    afternoonInStatus: '',
    afternoonOutStatus: '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
}

async function ensureCollections() {
  for (const name of [RECORDS, ADMINS, EMPLOYEES, RULES]) {
    try {
      await db.createCollection(name)
    } catch (e) {}
  }
}

async function isAdmin(openid) {
  const res = await db.collection(ADMINS).where({ _openid: openid }).limit(1).get()
  return res.data.length > 0
}

function distanceMeters(lat1, lng1, lat2, lng2) {
  const rad = function (d) { return d * Math.PI / 180 }
  const R = 6371000
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

async function getRule() {
  try {
    const res = await db.collection(RULES).limit(1).get()
    if (!res.data.length) return defaultRule()
    const saved = res.data[0]
    const defaults = defaultRule()
    return {
      _id: saved._id,
      periods: saved.periods && saved.periods.length ? saved.periods : defaults.periods,
      ranges: saved.ranges && saved.ranges.length ? saved.ranges : defaults.ranges,
      location: saved.location || null,
      radius: saved.radius || 200,
    }
  } catch (e) {
    return defaultRule()
  }
}

function findPeriod(rule, type) {
  const periods = rule.periods || []
  return periods.find(function (item) { return item.key === type })
}

exports.main = async (event) => {
  const openid = cloud.getWXContext().OPENID
  const action = event.action || ''

  if (SETUP_ACTIONS.indexOf(action) >= 0) {
    await ensureCollections()
  }

  if (action === 'login') {
    return { code: 0, openid }
  }

  if (action === 'getRule') {
    return { code: 0, rule: await getRule() }
  }

  if (action === 'myProfile') {
    if (!(await isAdmin(openid))) {
      const res = await db.collection(EMPLOYEES).where({ openid: openid }).limit(1).get()
      return { code: 0, employee: res.data[0] || null, isAdmin: false }
    }
    return { code: 0, employee: null, isAdmin: true }
  }

  if (action === 'bindEmployee') {
    const employeeNo = (event.employeeNo || '').trim()
    const name = (event.name || '').trim()
    if (!employeeNo || !name) return { code: 1, message: '请填写工号和姓名' }

    const res = await db.collection(EMPLOYEES).where({ employeeNo: employeeNo, name: name }).limit(1).get()
    if (!res.data.length) return { code: 1, message: '工号或姓名不匹配' }

    const employee = res.data[0]
    if (employee.openid && employee.openid !== openid) {
      return { code: 1, message: '该员工已被其他微信绑定' }
    }

    const bound = await db.collection(EMPLOYEES).where({ openid: openid }).limit(1).get()
    if (bound.data.length && bound.data[0]._id !== employee._id) {
      return { code: 1, message: '当前微信已绑定其他员工' }
    }

    await db.collection(EMPLOYEES).doc(employee._id).update({
      data: { openid: openid, boundAt: Date.now() },
    })
    return { code: 0, message: '绑定成功' }
  }

  if (action === 'today') {
    const parts = nowParts()
    const rule = await getRule()
    const recordRes = await db.collection(RECORDS).where({ _openid: openid, date: parts.date }).limit(1).get()
    let employee = null
    try {
      const empRes = await db.collection(EMPLOYEES).where({ openid: openid }).limit(1).get()
      employee = empRes.data[0] || null
    } catch (e) {}
    return {
      code: 0,
      record: recordRes.data[0] || emptyRecord(parts.date, openid),
      employee: employee,
      rule: rule,
      allowedTypes: allowedTypes(rule, parts.time),
      serverTime: parts.time,
    }
  }

  if (action === 'clock') {
    const type = event.type
    const config = PUNCHES.find(function (item) { return item.key === type })
    if (!config) return { code: 1, message: '无效的打卡类型' }

    const empRes = await db.collection(EMPLOYEES).where({ openid: openid }).limit(1).get()
    if (!empRes.data.length) return { code: 1, message: '请先绑定员工信息' }

    const rule = await getRule()
    const parts = nowParts()
    const allowed = allowedTypes(rule, parts.time)
    if (allowed.indexOf(type) < 0) {
      const range = rangeForType(rule, type)
      return {
        code: 1,
        message: '当前不在' + (range ? range.label : '可打卡') + '时段'
          + (range ? '（' + range.start + '-' + range.end + '）' : ''),
      }
    }

    const res = await db.collection(RECORDS).where({ _openid: openid, date: parts.date }).limit(1).get()
    const record = res.data[0]
    if (type === 'morningOut' && (!record || !record.morningIn)) {
      return { code: 1, message: '请先完成上午上班打卡' }
    }
    if (type === 'afternoonOut' && (!record || !record.afternoonIn)) {
      return { code: 1, message: '请先完成下午上班打卡' }
    }

    const period = findPeriod(rule, type)
    const status = punchStatus(type, parts.time, period)

    if (!rule.location || !rule.radius) {
      return { code: 1, message: '管理员尚未设置打卡地点' }
    }
    const location = event.location || {}
    if (!location.latitude || !location.longitude) {
      return { code: 1, message: '需要获取位置后才能打卡' }
    }
    const distance = distanceMeters(
      location.latitude, location.longitude,
      rule.location.latitude, rule.location.longitude
    )
    if (distance > rule.radius) {
      return { code: 1, message: '不在打卡范围内，距打卡点 ' + Math.round(distance) + ' 米' }
    }

    if (!record) {
      const data = emptyRecord(parts.date, openid)
      data[type] = parts.time
      data[STATUS_FIELDS[type]] = status
      data.employeeNo = empRes.data[0].employeeNo
      data.employeeName = empRes.data[0].name
      data.distance = Math.round(distance)
      await db.collection(RECORDS).add({ data: data })
    } else {
      const data = {}
      data[type] = parts.time
      data[STATUS_FIELDS[type]] = status
      data.employeeNo = empRes.data[0].employeeNo
      data.employeeName = empRes.data[0].name
      data.distance = Math.round(distance)
      data.updatedAt = Date.now()
      await db.collection(RECORDS).where({ _openid: openid, date: parts.date }).update({ data: data })
    }

    const updated = await db.collection(RECORDS).where({ _openid: openid, date: parts.date }).limit(1).get()
    return { code: 0, status: status, record: updated.data[0] }
  }

  if (action === 'myRecords') {
    const res = await db.collection(RECORDS)
      .where({ _openid: openid })
      .orderBy('date', 'desc')
      .limit(200)
      .get()
    let employee = null
    try {
      const empRes = await db.collection(EMPLOYEES).where({ openid: openid }).limit(1).get()
      employee = empRes.data[0] || null
    } catch (e) {}
    return { code: 0, records: res.data, employee: employee }
  }

  if (action === 'adminInit') {
    const res = await db.collection(ADMINS).limit(1).get()
    if (res.data.length) {
      const ok = res.data.some(function (item) { return item._openid === openid })
      return { code: ok ? 0 : 1, isAdmin: ok, openid: openid, message: ok ? '已是管理员' : '管理员已存在' }
    }
    await db.collection(ADMINS).add({
      data: { _openid: openid, role: 'admin', createdAt: Date.now() },
    })
    return { code: 0, isAdmin: true, openid: openid }
  }

  if (action === 'adminSaveRule') {
    if (!(await isAdmin(openid))) return { code: 1, message: '无管理员权限' }
    const rule = event.rule || {}
    if (!rule.periods || !rule.periods.length) return { code: 1, message: '打卡规则不完整' }
    const defaults = defaultRule()

    const data = {
      periods: rule.periods,
      ranges: rule.ranges && rule.ranges.length ? rule.ranges : defaults.ranges,
      location: rule.location || null,
      radius: Number(rule.radius) || 200,
      updatedAt: Date.now(),
    }
    if (rule._id) {
      await db.collection(RULES).doc(rule._id).update({ data: data })
    } else {
      await db.collection(RULES).add({ data: data })
    }
    return { code: 0, message: '规则已保存' }
  }

  if (action === 'adminListEmployees') {
    if (!(await isAdmin(openid))) return { code: 1, message: '无管理员权限' }
    const res = await db.collection(EMPLOYEES).orderBy('employeeNo', 'asc').limit(200).get()
    return { code: 0, employees: res.data }
  }

  if (action === 'adminAddEmployee') {
    if (!(await isAdmin(openid))) return { code: 1, message: '无管理员权限' }
    const employeeNo = (event.employeeNo || '').trim()
    const name = (event.name || '').trim()
    if (!employeeNo || !name) return { code: 1, message: '请填写工号和姓名' }

    const exists = await db.collection(EMPLOYEES).where({ employeeNo: employeeNo }).limit(1).get()
    if (exists.data.length) return { code: 1, message: '该工号已存在' }

    await db.collection(EMPLOYEES).add({
      data: {
        employeeNo: employeeNo,
        name: name,
        department: (event.department || '').trim(),
        openid: '',
        createdAt: Date.now(),
      },
    })
    return { code: 0, message: '员工已添加' }
  }

  if (action === 'adminRemoveEmployee') {
    if (!(await isAdmin(openid))) return { code: 1, message: '无管理员权限' }
    if (!event.id) return { code: 1, message: '缺少员工 ID' }
    await db.collection(EMPLOYEES).doc(event.id).remove()
    return { code: 0, message: '员工已删除' }
  }

  if (action === 'adminList') {
    if (!(await isAdmin(openid))) {
      return { code: 1, isAdmin: false, openid: openid }
    }
    const records = await db.collection(RECORDS).orderBy('date', 'desc').limit(200).get()
    const employees = await db.collection(EMPLOYEES).limit(200).get()
    return {
      code: 0,
      isAdmin: true,
      openid: openid,
      records: records.data,
      employees: employees.data,
    }
  }

  return { code: 1, message: '未知操作' }
}
