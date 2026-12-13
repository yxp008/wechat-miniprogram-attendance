var cloud = require('../../../utils/cloud.js')

Page({
  data: {
    employeeNo: '',
    name: '',
    department: '',
    employees: [],
  },

  onLoad() {
    cloud.init()
  },

  onShow() {
    this.load()
  },

  onInput(e) {
    var data = {}
    data[e.currentTarget.dataset.field] = e.detail.value
    this.setData(data)
  },

  load() {
    var that = this
    cloud.call('adminListEmployees').then(function (res) {
      if (res.code !== 0) throw new Error(res.message || '读取失败')
      that.setData({ employees: res.employees || [] })
    }).catch(function (err) {
      wx.showToast({ title: err.message || '读取失败', icon: 'none' })
    })
  },

  addEmployee() {
    var that = this
    if (!this.data.employeeNo || !this.data.name) {
      wx.showToast({ title: '请填写工号和姓名', icon: 'none' })
      return
    }

    wx.showLoading({ title: '添加中' })
    cloud.call('adminAddEmployee', {
      employeeNo: this.data.employeeNo,
      name: this.data.name,
      department: this.data.department,
    }).then(function (res) {
      wx.hideLoading()
      if (res.code !== 0) throw new Error(res.message || '添加失败')
      wx.showToast({ title: '添加成功', icon: 'success' })
      that.setData({ employeeNo: '', name: '', department: '' })
      that.load()
    }).catch(function (err) {
      wx.hideLoading()
      wx.showToast({ title: err.message || '添加失败', icon: 'none' })
    })
  },

  removeEmployee(e) {
    var that = this
    var id = e.currentTarget.dataset.id
    var name = e.currentTarget.dataset.name
    wx.showModal({
      title: '删除员工',
      content: '确认删除 ' + name + ' 吗？',
      success: function (res) {
        if (!res.confirm) return
        wx.showLoading({ title: '删除中' })
        cloud.call('adminRemoveEmployee', { id: id }).then(function (result) {
          wx.hideLoading()
          if (result.code !== 0) throw new Error(result.message || '删除失败')
          wx.showToast({ title: '已删除', icon: 'success' })
          that.load()
        }).catch(function (err) {
          wx.hideLoading()
          wx.showToast({ title: err.message || '删除失败', icon: 'none' })
        })
      },
    })
  },
})
