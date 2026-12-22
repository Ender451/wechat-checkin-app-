// 数据同步实现方案

// 同步服务管理
class SyncService {
  constructor() {
    this.baseURL = 'https://your-domain.com/api'
    this.token = wx.getStorageSync('auth_token') || null
    this.lastSyncTime = wx.getStorageSync('last_sync_time') || 0
  }

  // 用户登录
  async login() {
    try {
      const code = await this.getWxCode()
      const res = await wx.request({
        url: `${this.baseURL}/auth/login`,
        method: 'POST',
        data: { code }
      })
      
      if (res.data.success) {
        this.token = res.data.data.token
        wx.setStorageSync('auth_token', this.token)
        return res.data.data.userInfo
      }
    } catch (error) {
      console.error('登录失败:', error)
      return null
    }
  }

  // 获取微信登录code
  getWxCode() {
    return new Promise((resolve, reject) => {
      wx.login({
        success: (res) => resolve(res.code),
        fail: reject
      })
    })
  }

  // 上传打卡记录
  async uploadRecord(record) {
    try {
      const res = await wx.request({
        url: `${this.baseURL}/records`,
        method: 'POST',
        header: {
          'Authorization': `Bearer ${this.token}`
        },
        data: record
      })
      return res.data.success
    } catch (error) {
      console.error('上传记录失败:', error)
      return false
    }
  }

  // 下载记录
  async downloadRecords(startDate, endDate) {
    try {
      const res = await wx.request({
        url: `${this.baseURL}/records`,
        method: 'GET',
        header: {
          'Authorization': `Bearer ${this.token}`
        },
        data: { startDate, endDate }
      })
      return res.data.success ? res.data.data.records : []
    } catch (error) {
      console.error('下载记录失败:', error)
      return []
    }
  }

  // 全量同步
  async fullSync() {
    try {
      // 上传本地数据
      const localRecords = wx.getStorageSync('clockRecords') || []
      if (localRecords.length > 0) {
        await wx.request({
          url: `${this.baseURL}/sync/upload`,
          method: 'POST',
          header: {
            'Authorization': `Bearer ${this.token}`
          },
          data: { records: localRecords }
        })
      }

      // 下载服务器数据
      const serverRecords = await this.downloadRecords()
      
      // 合并数据（以服务器数据为主，保留本地新增）
      const mergedRecords = this.mergeRecords(localRecords, serverRecords)
      wx.setStorageSync('clockRecords', mergedRecords)
      
      // 更新同步时间
      this.lastSyncTime = Date.now()
      wx.setStorageSync('last_sync_time', this.lastSyncTime)
      
      return true
    } catch (error) {
      console.error('全量同步失败:', error)
      return false
    }
  }

  // 合并记录数据
  mergeRecords(local, server) {
    const recordMap = new Map()
    
    // 先添加服务器数据
    server.forEach(record => {
      recordMap.set(record.date, record)
    })
    
    // 合并本地数据（如果日期相同且本地更新时间更晚，则用本地数据）
    local.forEach(record => {
      const serverRecord = recordMap.get(record.date)
      if (!serverRecord || this.isLocalNewer(record, serverRecord)) {
        recordMap.set(record.date, record)
      }
    })
    
    return Array.from(recordMap.values())
  }

  // 判断本地记录是否更新
  isLocalNewer(localRecord, serverRecord) {
    // 简单的时间比较逻辑
    return localRecord.updatedAt > serverRecord.updatedAt
  }
}

// 在打卡页面中的集成示例
// const syncService = new SyncService()
// 
// // 修改打卡函数，添加同步逻辑
// async mainWorkClock() {
//   // 原有的本地打卡逻辑...
//   
//   // 打卡成功后，异步上传到服务器
//   if (success) {
//     syncService.uploadRecord(todayRecord).catch(console.error)
//   }
// }
// 
// // 页面加载时进行同步检查
// async onLoad() {
//   // 原有逻辑...
//   
//   // 检查是否需要同步
//   if (Date.now() - syncService.lastSyncTime > 24 * 60 * 60 * 1000) {
//     await syncService.fullSync()
//   }
// }