// stats.js - 支持多时段统计分析
Page({
  data: {
    records: [],
    stats: {
      totalDays: 0,
      avgWorkTime: '0小时0分钟',
      avgOvertimeTime: '0小时0分钟',
      totalOvertimeTime: '0小时0分钟',
      totalOvertimeDays: 0,
      earliestClockIn: '--',
      latestClockOut: '--'
    },
    chartData: null,
    // 全局时间范围：统计卡片 / 折线图 / 热力图（未锁定时）共同的数据口径
    rangeNames: ['最近30天', '最近90天', '本年', '全部时间', '自定义范围'],
    rangeTypes: ['30d', '90d', 'year', 'all', 'custom'],
    rangeIndex: 0,
    rangeLabel: '最近30天',
    rangeType: '30d',
    rangeIsCustom: false,
    rangeStart: '',
    rangeEnd: '',
    rangeText: '',
    rangeDays: 0,
    trendTitle: '上下班时间趋势 · 最近30天',
    heatmapLocked: false,
    chartWindowEnabled: false,
    chartWindowStart: 0,
    chartWindowMax: 0,
    chartWindowSize: 90,
    chartWindowSizeIndex: 1,
    chartWindowSizeLabel: '90天',
    chartWindowSizeNames: ['30天', '90天', '180天', '365天'],
    chartWindowSizes: [30, 90, 180, 365],
    chartWindowTotal: 0,
    chartWindowRange: '',
    windowLeftPercent: 0,
    windowWidthPercent: 30,
    chartSmoothed: false,
    chartSmoothInfo: '',
    heatmapRangeNames: ['最近30天', '最近90天', '本年', '自定义范围'],
    heatmapRangeTypes: ['30d', '90d', 'year', 'custom'],
    heatmapRangeIndex: 0,
    heatmapRangeLabel: '最近30天',
    heatmapRangeType: '30d',
    heatmapIsCustom: false,
    heatmapAnchor: '',
    heatmapCustomStart: '',
    heatmapCustomEnd: '',
    heatmap: null,
    dayDetail: { show: false }
  },

  // 统一的日期格式化方法 - 返回 YYYY/MM/DD 格式
  formatDate(date) {
    const d = date || new Date()
    const year = d.getFullYear()
    const month = d.getMonth() + 1
    const day = d.getDate()
    return year + '/' + (month < 10 ? '0' + month : month) + '/' + (day < 10 ? '0' + day : day)
  },

  // 格式化时间显示 - 只显示小时和分钟，兼容 HH:MM 和 HH:MM:SS 格式
  formatTimeForDisplay(time) {
    if (!time || typeof time !== 'string') {
      return time
    }
    
    const timeParts = time.split(':')
    if (timeParts.length >= 2) {
      // 只取小时和分钟部分
      const hours = timeParts[0]
      const minutes = timeParts[1]
      return `${hours}:${minutes}`
    }
    
    return time // 如果格式异常，返回原值
  },

  // 将时间字符串转换为分钟数（用于比较时间早晚）
  timeToMinutes(time) {
    if (!time || typeof time !== 'string') {
      return 0
    }
    
    const timeParts = time.split(':')
    if (timeParts.length >= 2) {
      const hours = parseInt(timeParts[0]) || 0
      const minutes = parseInt(timeParts[1]) || 0
      return hours * 60 + minutes
    }
    
    return 0
  },

  // 将分钟数转换为时间字符串
  minutesToTime(minutes) {
    if (!minutes || minutes === 0) {
      return '00:00:00'
    }
    
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60
    return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:00`
  },

  // 将秒数转换为时长字符串
  secondsToDuration(seconds) {
    if (!seconds || seconds === 0) {
      return '00:00:00'
    }
    
    const hours = Math.floor(seconds / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)
    const secs = seconds % 60
    
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  },

  onLoad() {
    this.migrateData() // 迁移历史数据，统一日期格式
    const now = new Date()
    const defaultStart = new Date(now)
    defaultStart.setDate(defaultStart.getDate() - 29)
    this.setData({
      rangeStart: this.formatDate(defaultStart).replace(/\//g, '-'),
      rangeEnd: this.formatDate(now).replace(/\//g, '-'),
      heatmapAnchor: this.formatDate(now),
      heatmapCustomStart: this.formatDate(defaultStart).replace(/\//g, '-'),
      heatmapCustomEnd: this.formatDate(now).replace(/\//g, '-')
    })
    this.loadRecords()
  },

  // 解析 YYYY/MM/DD 或 YYYY-MM-DD，避免字符串构造 Date 的兼容问题
  parseDateStr(str) {
    const parts = String(str).replace(/-/g, '/').split('/')
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
  },

  // 短日期显示 M/D
  shortDate(date) {
    return `${date.getMonth() + 1}/${date.getDate()}`
  },

  // 计算全局时间范围（唯一真相来源）
  computeGlobalRange() {
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const clamp = d => (d > today ? new Date(today) : d)
    const type = this.data.rangeType
    let start
    let end

    if (type === 'custom') {
      start = this.parseDateStr(this.data.rangeStart)
      end = clamp(this.parseDateStr(this.data.rangeEnd))
      if (start > end) start = new Date(end)
    } else if (type === 'year') {
      start = new Date(today.getFullYear(), 0, 1)
      end = today
    } else if (type === 'all') {
      const records = wx.getStorageSync('clockRecords') || []
      const dates = records.map(r => r.date).filter(d => d).map(d => this.parseDateStr(d))
      if (dates.length === 0) {
        start = new Date(today)
        end = today
      } else {
        start = new Date(Math.min(...dates))
        end = clamp(new Date(Math.max(...dates)))
      }
    } else {
      const span = type === '90d' ? 90 : 30
      end = today
      start = new Date(today)
      start.setDate(start.getDate() - (span - 1))
    }

    start = new Date(start.getFullYear(), start.getMonth(), start.getDate())
    end = new Date(end.getFullYear(), end.getMonth(), end.getDate())
    const days = Math.round((end - start) / 86400000) + 1
    return { start, end, days }
  },

  // 切换全局范围类型
  onRangeChange(e) {
    const index = Number(e.detail.value)
    const type = this.data.rangeTypes[index]
    this.setData({
      rangeIndex: index,
      rangeLabel: this.data.rangeNames[index],
      rangeType: type,
      rangeIsCustom: type === 'custom'
    }, () => this.loadRecords())
  },

  // 自定义范围：修改开始日期
  onRangeStartChange(e) {
    const start = e.detail.value
    let end = this.data.rangeEnd
    if (start > end) end = start
    this.setData({ rangeStart: start, rangeEnd: end }, () => this.loadRecords())
  },

  // 自定义范围：修改结束日期
  onRangeEndChange(e) {
    const end = e.detail.value
    let start = this.data.rangeStart
    if (start > end) start = end
    this.setData({ rangeStart: start, rangeEnd: end }, () => this.loadRecords())
  },

  // 迁移历史数据，统一日期格式
  migrateData() {
    try {
      const records = wx.getStorageSync('clockRecords') || []
      let hasChanges = false
      
      const migratedRecords = records.map(record => {
        let updatedRecord = record
        let recordChanged = false
        
        // 处理旧数据格式迁移
        if (record.type && (record.type === '上班' || record.type === '下班')) {
          // 旧格式数据，跳过已在app.js中处理
          return record
        }
        
        return updatedRecord
      })
      
      if (hasChanges) {
        wx.setStorageSync('clockRecords', migratedRecords)
        console.log('统计数据页面：历史数据迁移完成')
      }
    } catch (error) {
      console.error('统计数据页面：数据迁移失败:', error)
    }
  },

  onShow() {
    this.loadRecords()
  },

  loadRecords() {
    const records = wx.getStorageSync('clockRecords') || []
    const range = this.computeGlobalRange()
    
    // 生成日期范围
    const dateRange = this.generateDateRange(range)
    
    // 为每个日期获取对应的多时段记录
    const processedRecords = dateRange.map(date => {
      const dayRecord = records.find(record => record.date === date)
      
      if (dayRecord && dayRecord.periods) {
        // 新格式多时段数据
        const mainPeriods = dayRecord.periods.filter(p => p.type === 'main')
        const overtimePeriods = dayRecord.periods.filter(p => p.type === 'overtime')
        
        // 找到主工作时段中最早上班时间和最晚下班时间
        let earliestClockIn = null
        let latestClockOut = null
        let totalMainDuration = 0
        
        // 找主时段最早上班时间
        const validMainClockInTimes = mainPeriods
          .filter(p => p.clockIn)
          .map(p => this.timeToMinutes(p.clockIn))
        if (validMainClockInTimes.length > 0) {
          const minMinutes = Math.min(...validMainClockInTimes)
          earliestClockIn = this.minutesToTime(minMinutes)
        }
        
        // 找主时段最晚下班时间
        const validMainClockOutTimes = mainPeriods
          .filter(p => p.clockOut)
          .map(p => this.timeToMinutes(p.clockOut))
        if (validMainClockOutTimes.length > 0) {
          const maxMinutes = Math.max(...validMainClockOutTimes)
          latestClockOut = this.minutesToTime(maxMinutes)
        }
        
        // 计算总主工作时长
        mainPeriods.forEach(period => {
          if (period.duration) {
            const [h, m, s] = period.duration.split(':').map(Number)
              totalMainDuration += h * 3600 + m * 60 + s
          }
        })
        
        return {
          date: date,
          dateStr: this.formatDateStr(date),
          weekDay: this.getWeekDay(date),
          clockIn: earliestClockIn ? this.formatTimeForDisplay(earliestClockIn) : '',
          clockOut: latestClockOut ? this.formatTimeForDisplay(latestClockOut) : '',
          duration: totalMainDuration > 0 ? this.secondsToDuration(totalMainDuration) : null,
          totalDuration: dayRecord.totalWorkTime || null,
          overtimeDuration: this.calculateTotalOvertimeDuration(overtimePeriods),
          hasOvertime: overtimePeriods.length > 0
        }
      } else {
        // 空记录
        return {
          date: date,
          dateStr: this.formatDateStr(date),
          weekDay: this.getWeekDay(date),
          clockIn: '',
          clockOut: '',
          duration: null,
          totalDuration: null,
          overtimeDuration: null,
          hasOvertime: false
        }
      }
    })
    
    this.setData({
      records: processedRecords,
      rangeText: `${this.formatDate(range.start)} - ${this.formatDate(range.end)}`,
      rangeDays: range.days,
      trendTitle: `上下班时间趋势 · ${this.data.rangeLabel}`
    })
    this.calculateStats(processedRecords)
    this.buildHeatmap() // 热力图跟随全局范围，或被独立锁定
    this.processChartData(processedRecords) // 折线图按需启用局部放大窗口
  },

  // 计算总加班时长
  calculateTotalOvertimeDuration(overtimePeriods) {
    if (!overtimePeriods || overtimePeriods.length === 0) {
      return null
    }
    
    let totalSeconds = 0
    overtimePeriods.forEach(period => {
      if (period.duration) {
        const [h, m, s] = period.duration.split(':').map(Number)
        totalSeconds += h * 3600 + m * 60 + s
      }
    })
    
    const hours = Math.floor(totalSeconds / 3600)
    const minutes = Math.floor((totalSeconds % 3600) / 60)
    const seconds = totalSeconds % 60
    
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
  },

  // 格式化日期字符串
  formatDateStr(dateStr) {
    const dateObj = new Date(dateStr)
    const month = dateObj.getMonth() + 1
    const day = dateObj.getDate()
    return (month < 10 ? '0' + month : month) + '-' + (day < 10 ? '0' + day : day)
  },

  // 获取星期几
  getWeekDay(dateStr) {
    const dateObj = new Date(dateStr)
    const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
    return weekDays[dateObj.getDay()]
  },

  // 生成全局范围内的日期序列
  generateDateRange(range) {
    const r = range || this.computeGlobalRange()
    const dateRange = []
    const current = new Date(r.start)
    while (current <= r.end) {
      dateRange.push(this.formatDate(current))
      current.setDate(current.getDate() + 1)
    }
    return dateRange
  },

  // 添加页面显示时的重绘
  onReady() {
    if (this.data.chartData) {
      setTimeout(() => {
        this.drawChart()
      }, 100)
    }
  },

  // 计算统计数据
  calculateStats(records) {
    if (records.length === 0) {
      this.setData({
        stats: {
          totalDays: 0,
          avgWorkTime: '0小时0分钟',
          avgOvertimeTime: '0小时0分钟',
          totalOvertimeTime: '0小时0分钟',
          totalOvertimeDays: 0,
          earliestClockIn: '--',
          latestClockOut: '--'
        }
      })
      return
    }

    // 处理多时段数据
    let validDays = []
    let clockInTimes = []
    let clockOutTimes = []
    let workSeconds = 0
    let overtimeSeconds = 0
    let overtimeDays = 0
    let mainWorkDays = [] // 有主工作时段的天数，用于计算平均工作时长

    records.forEach(record => {
      // 只要有任何时段（主时段或加班时段）且有上下班时间就认为是有效天数
      if (record.clockIn && record.clockOut) {
        validDays.push(record.date)
        clockInTimes.push(record.clockIn)
        clockOutTimes.push(record.clockOut)
      }
      
      // 计算主工作时长，只有有主工作时段的天才计入平均工作时长统计
      if (record.duration) {
        const [h, m, s] = record.duration.split(':').map(Number)
        workSeconds += h * 3600 + m * 60 + s
        mainWorkDays.push(record.date) // 记录有主工作时段的天数
      }
      
      // 计算加班时长
      if (record.overtimeDuration) {
        const [oh, om, os] = record.overtimeDuration.split(':').map(Number)
        overtimeSeconds += oh * 3600 + om * 60 + os
      }
      
      // 统计加班天数（只要有加班时段就算加班天）
      if (record.hasOvertime) {
        overtimeDays++
      }
    })

    // 计算平均工作时长（只计算有主工作时段的天数）
    const avgWorkSeconds = mainWorkDays.length > 0 ? Math.round(workSeconds / mainWorkDays.length) : 0
    const avgWorkHours = Math.floor(avgWorkSeconds / 3600)
    const avgWorkMinutes = Math.floor((avgWorkSeconds % 3600) / 60)

    // 计算平均加班时长
    const avgOvertimeSeconds = overtimeDays > 0 ? Math.round(overtimeSeconds / overtimeDays) : 0
    const avgOvertimeHours = Math.floor(avgOvertimeSeconds / 3600)
    const avgOvertimeMinutes = Math.floor((avgOvertimeSeconds % 3600) / 60)

    // 计算总加班时长
    const totalOvertimeHours = Math.floor(overtimeSeconds / 3600)
    const totalOvertimeMinutes = Math.floor((overtimeSeconds % 3600) / 60)

    // 找出最早上班时间和最晚下班时间
    let earliestClockIn = '--'
    let latestClockOut = '--'
    
    if (clockInTimes.length > 0) {
      earliestClockIn = clockInTimes[0]
      for (let k = 1; k < clockInTimes.length; k++) {
        if (clockInTimes[k] < earliestClockIn) {
          earliestClockIn = clockInTimes[k]
        }
      }
    }
    
    if (clockOutTimes.length > 0) {
      latestClockOut = clockOutTimes[0]
      for (let m = 1; m < clockOutTimes.length; m++) {
        if (clockOutTimes[m] > latestClockOut) {
          latestClockOut = clockOutTimes[m]
        }
      }
    }

    // 格式化显示时间，只显示小时和分钟
    const displayEarliestClockIn = earliestClockIn === '--' ? '--' : this.formatTimeForDisplay(earliestClockIn)
    const displayLatestClockOut = latestClockOut === '--' ? '--' : this.formatTimeForDisplay(latestClockOut)

    this.setData({
      stats: {
        totalDays: validDays.length,
        avgWorkTime: avgWorkHours + '小时' + avgWorkMinutes + '分钟',
        avgOvertimeTime: avgOvertimeHours + '小时' + avgOvertimeMinutes + '分钟',
        totalOvertimeTime: totalOvertimeHours + '小时' + totalOvertimeMinutes + '分钟',
        totalOvertimeDays: overtimeDays,
        earliestClockIn: displayEarliestClockIn,
        latestClockOut: displayLatestClockOut
      }
    })
  },

  // 处理图表数据
  processChartData(records) {
    var dates = []
    var clockInData = []
    var clockOutData = []
    var workHoursData = []
    var overtimeHoursData = []

    // 统一基于全局范围内的每日记录生成图表数据
    {
      // 逐日生成完整数据（不采样），点数过多时由局部放大窗口决定显示区间
      for (var i = 0; i < records.length; i++) {
        var record = records[i]
        var dateObj = new Date(record.date)
        var month = (dateObj.getMonth() + 1).toString().padStart(2, '0')
        var day = dateObj.getDate().toString().padStart(2, '0')
        
        // 标签统一为 月-日，完整年份由窗口范围提示给出（canvas 不渲染换行符）
        dates.push(month + '-' + day)
        
        // 标准化时间格式，兼容 HH:MM 和 HH:MM:SS
        var normalizeTime = function(time) {
          if (!time || typeof time !== 'string') return null
          var timeParts = time.split(':')
          if (timeParts.length === 2) {
            return time + ':00'  // HH:MM -> HH:MM:SS
          } else if (timeParts.length === 3) {
            return time          // HH:MM:SS 保持不变
          } else {
            return null          // 格式异常
          }
        }

        if (record.clockIn) {
          var normalizedClockIn = normalizeTime(record.clockIn)
          if (normalizedClockIn) {
            var timeParts = normalizedClockIn.split(':')
            var hours = parseInt(timeParts[0]) + parseInt(timeParts[1]) / 60 + parseInt(timeParts[2]) / 3600
            clockInData.push(hours)
          } else {
            clockInData.push(null)
          }
        } else {
          clockInData.push(null)
        }

        if (record.clockOut) {
          var normalizedClockOut = normalizeTime(record.clockOut)
          if (normalizedClockOut) {
            var timeParts2 = normalizedClockOut.split(':')
            var hours2 = parseInt(timeParts2[0]) + parseInt(timeParts2[1]) / 60 + parseInt(timeParts2[2]) / 3600
            clockOutData.push(hours2)
          } else {
            clockOutData.push(null)
          }
        } else {
          clockOutData.push(null)
        }

        // 计算工作时长（始终 push，保证各数据数组长度一致）
        if (record.clockIn && record.clockOut && record.duration) {
          var durationParts = record.duration.split(':')
          if (durationParts.length === 3) {
            workHoursData.push(parseInt(durationParts[0]) + parseInt(durationParts[1]) / 60 + parseInt(durationParts[2]) / 3600)
          } else {
            workHoursData.push(null)
          }
        } else {
          workHoursData.push(null)
        }

        // 加班时长数据
        if (record.overtimeDuration) {
          var overtimeParts = record.overtimeDuration.split(':')
          if (overtimeParts.length === 3) {
            overtimeHoursData.push(parseInt(overtimeParts[0]) + parseInt(overtimeParts[1]) / 60 + parseInt(overtimeParts[2]) / 3600)
          } else {
            overtimeHoursData.push(0)
          }
        } else {
          overtimeHoursData.push(0)
        }
      }
    }

    if (dates.length > 60) {
      // 全量数据缓存在实例上，避免大体积 setData
      this.fullChartData = {
        dates: dates,
        clockInData: clockInData,
        clockOutData: clockOutData,
        workHoursData: workHoursData,
        overtimeHoursData: overtimeHoursData,
        fullDates: records.map(r => r.date)
      }
      // 默认定位到最近的一段
      this.applyChartWindow(dates.length)
      return
    }

    this.fullChartData = null
    this.setData({
      chartWindowEnabled: false,
      chartSmoothed: false,
      chartData: {
        dates: dates,
        clockInData: clockInData,
        clockOutData: clockOutData,
        workHoursData: workHoursData,
        overtimeHoursData: overtimeHoursData
      }
    }, () => this.drawChart())
  },

  // ===== 折线图局部放大窗口 =====

  // 取窗口范围文字
  getWindowRangeText(start) {
    const full = this.fullChartData
    if (!full || !full.fullDates || full.fullDates.length === 0) return ''
    const size = Math.min(this.data.chartWindowSize, full.fullDates.length)
    const s = Math.max(0, Math.min(start, full.fullDates.length - size))
    const e = Math.min(s + size, full.fullDates.length) - 1
    return `${full.fullDates[s]} - ${full.fullDates[e]}`
  },

  // 计算窗口块在轨道上的视觉宽度与位置（按比例，轨道代表整个时间轴）
  calcWindowVisual(start) {
    const full = this.fullChartData
    if (!full || full.dates.length === 0) {
      return { windowLeftPercent: 0, windowWidthPercent: 100 }
    }
    const total = full.dates.length
    const size = Math.min(this.data.chartWindowSize, total)
    const maxStart = Math.max(0, total - size)
    const trackWidth = this.trackWidth || 300
    const minPercent = Math.min((24 / trackWidth) * 100, 100) // 至少 24px，便于触摸拖动
    const widthPercent = Math.max((size / total) * 100, minPercent)
    const leftPercent = maxStart > 0
      ? (Math.max(0, Math.min(start, maxStart)) / maxStart) * (100 - widthPercent)
      : 0
    return { windowLeftPercent: leftPercent, windowWidthPercent: widthPercent }
  },

  // 测量轨道实际宽度，用于像素与索引之间的换算
  measureWindowTrack() {
    wx.createSelectorQuery().in(this).select('.window-track').boundingClientRect(rect => {
      if (rect && rect.width > 0 && (this.trackWidth !== rect.width || this.trackLeft !== rect.left)) {
        this.trackWidth = rect.width
        this.trackLeft = rect.left
        this.setData(this.calcWindowVisual(this.data.chartWindowStart))
      }
    }).exec()
  },

  // 按窗口起始位置切片并绘制
  applyChartWindow(start) {
    const full = this.fullChartData
    if (!full || full.dates.length === 0) {
      this.setData({ chartWindowEnabled: false, chartData: null })
      return
    }

    const size = Math.min(this.data.chartWindowSize, full.dates.length)
    const maxStart = Math.max(0, full.dates.length - size)
    const s = Math.max(0, Math.min(start, maxStart))
    const end = Math.min(s + size, full.dates.length)
    const visual = this.calcWindowVisual(s)
    const sliced = {
      dates: full.dates.slice(s, end),
      clockInData: full.clockInData.slice(s, end),
      clockOutData: full.clockOutData.slice(s, end),
      workHoursData: full.workHoursData.slice(s, end),
      overtimeHoursData: full.overtimeHoursData.slice(s, end)
    }
    const smooth = this.smoothChartData(sliced)

    this.setData({
      chartWindowEnabled: maxStart > 0,
      chartWindowStart: s,
      chartWindowMax: maxStart,
      chartWindowTotal: full.dates.length,
      chartWindowRange: this.getWindowRangeText(s),
      windowLeftPercent: visual.windowLeftPercent,
      windowWidthPercent: visual.windowWidthPercent,
      chartSmoothed: smooth.smoothed,
      chartSmoothInfo: smooth.smoothed ? `约 ${smooth.bucketDays} 天/点` : '',
      chartData: smooth.data
    }, () => {
      this.measureWindowTrack()
      this.drawChart()
    })
  },

  // 拖动窗口块：记录起点
  onWindowTouchStart(e) {
    this.dragStartX = e.touches[0].clientX
    this.dragStartIndex = this.data.chartWindowStart
    this.dragMaxStart = this.data.chartWindowMax
    this.dragTrackWidth = this.trackWidth || 300
    this.dragUsablePercent = 100 - this.data.windowWidthPercent
  },

  // 拖动中：只移动窗口块与范围文字，不重绘图表
  onWindowTouchMove(e) {
    if (this.dragStartX === undefined) return
    const deltaPx = e.touches[0].clientX - this.dragStartX
    const usablePx = this.dragTrackWidth * (this.dragUsablePercent / 100)
    let next = (this.dragMaxStart > 0 && usablePx > 0)
      ? this.dragStartIndex + Math.round(deltaPx / usablePx * this.dragMaxStart)
      : 0
    next = Math.max(0, Math.min(next, this.dragMaxStart))

    if (next !== this.data.chartWindowStart) {
      this.setData({
        chartWindowStart: next,
        chartWindowRange: this.getWindowRangeText(next),
        windowLeftPercent: this.calcWindowVisual(next).windowLeftPercent
      })
    }
  },

  // 松手后重绘图表
  onWindowTouchEnd() {
    this.dragStartX = undefined
    this.applyChartWindow(this.data.chartWindowStart)
  },

  // 点击轨道空白处：把窗口中心移到点击位置
  onWindowTrackTouchStart(e) {
    if (!this.trackLeft) return
    const clientX = e.touches[0].clientX
    const percent = (clientX - this.trackLeft) / (this.trackWidth || 300) * 100
    const usable = 100 - this.data.windowWidthPercent
    if (usable <= 0) return
    const next = Math.max(0, Math.min(
      Math.round((percent - this.data.windowWidthPercent / 2) / usable * this.data.chartWindowMax),
      this.data.chartWindowMax
    ))
    this.setData({ chartWindowStart: next })
    this.applyChartWindow(next)
  },

  // 切换窗口长度
  onChartWindowSizeChange(e) {
    const index = Number(e.detail.value)
    this.setData({
      chartWindowSizeIndex: index,
      chartWindowSizeLabel: this.data.chartWindowSizeNames[index],
      chartWindowSize: this.data.chartWindowSizes[index]
    }, () => {
      if (this.fullChartData) {
        this.applyChartWindow(this.fullChartData.dates.length)
      }
    })
  },

  // 大区间渲染层聚合：分桶求均值，桶内所有数据都参与计算，仅降低绘制点数
  smoothChartData(chartData) {
    const MAX_POINTS = 60
    const n = chartData.dates.length
    if (n <= MAX_POINTS) {
      return { data: chartData, smoothed: false, bucketDays: 1 }
    }

    const bucketSize = n / MAX_POINTS
    const avgOf = (arr, from, to) => {
      let sum = 0
      let count = 0
      for (let i = from; i < to; i++) {
        const v = arr[i]
        if (v !== null && v !== undefined) {
          sum += v
          count++
        }
      }
      return count > 0 ? sum / count : null
    }

    const dates = []
    const clockInData = []
    const clockOutData = []
    const workHoursData = []
    const overtimeHoursData = []

    for (let b = 0; b < MAX_POINTS; b++) {
      const from = Math.floor(b * bucketSize)
      const to = Math.min(Math.floor((b + 1) * bucketSize), n)
      if (to <= from) continue
      dates.push(chartData.dates[from])
      clockInData.push(avgOf(chartData.clockInData, from, to))
      clockOutData.push(avgOf(chartData.clockOutData, from, to))
      workHoursData.push(avgOf(chartData.workHoursData, from, to))
      const overtime = avgOf(chartData.overtimeHoursData, from, to)
      overtimeHoursData.push(overtime === null ? 0 : overtime)
    }

    return {
      data: { dates, clockInData, clockOutData, workHoursData, overtimeHoursData },
      smoothed: true,
      bucketDays: Math.round(bucketSize)
    }
  },

  // 二次贝塞尔中点平滑：以数据点为控制点、中点为落点，曲线不过度超调
  drawSmoothLine(ctx, points) {
    if (points.length === 0) return
    ctx.moveTo(points[0].x, points[0].y)
    if (points.length === 1) return
    if (points.length === 2) {
      ctx.lineTo(points[1].x, points[1].y)
      return
    }
    for (let i = 1; i < points.length - 1; i++) {
      const midX = (points[i].x + points[i + 1].x) / 2
      const midY = (points[i].y + points[i + 1].y) / 2
      ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY)
    }
    const last = points[points.length - 1]
    ctx.lineTo(last.x, last.y)
  },

  // 绘制折线图和柱状图
  // 使用 Canvas 2D（同层渲染），避免旧版原生 canvas 在弹窗/滚动后白屏
  drawChart() {
    if (!this.data.chartData) return

    wx.createSelectorQuery().in(this).select('#timeChart').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) return
      const canvas = res[0].node
      const ctx = canvas.getContext('2d')
      const dpr = (wx.getSystemInfoSync().pixelRatio || 1)
      canvas.width = res[0].width * dpr
      canvas.height = res[0].height * dpr
      ctx.scale(dpr, dpr)
      this.drawChartWithContext(ctx)
    })
  },

  drawChartWithContext(ctx) {
    try {
      var chartData = this.data.chartData
      var canvasWidth = 360 // 增加宽度以获得更清晰的显示
      var canvasHeight = 260 // 增加高度以获得更清晰的显示
      var padding = 30 // 减少边距，增加图表显示区域
      var rightPadding = 60 // 右侧额外空间给刻度标签
      var chartWidth = canvasWidth - padding - rightPadding
      var chartHeight = canvasHeight - 2 * padding

      // 清空画布并绘制背景
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvasWidth, canvasHeight)

      // 绘制坐标轴
      ctx.strokeStyle = '#cccccc'
      ctx.lineWidth = 1
      
      // Y轴（左侧 - 上下班时间）
      ctx.beginPath()
      ctx.moveTo(padding, padding)
      ctx.lineTo(padding, canvasHeight - padding)
      ctx.stroke()
      
      // 右侧Y轴（工作时长）
      ctx.beginPath()
      ctx.moveTo(canvasWidth - rightPadding + 20, padding)
      ctx.lineTo(canvasWidth - rightPadding + 20, canvasHeight - padding)
      ctx.stroke()
      
      // X轴
      ctx.beginPath()
      ctx.moveTo(padding, canvasHeight - padding)
      ctx.lineTo(canvasWidth - rightPadding, canvasHeight - padding)
      ctx.stroke()

      // 计算实际的时间范围（基于真实数据）
      var allTimeData = []
      allTimeData.push(...chartData.clockInData.filter(t => t !== null))
      allTimeData.push(...chartData.clockOutData.filter(t => t !== null))
      
      var timeAxisMin, timeAxisMax, timeAxisStep
      if (allTimeData.length > 0) {
        var minTime = Math.min(...allTimeData)
        var maxTime = Math.max(...allTimeData)
        
        // 扩展时间范围，让数据有适当的边距
        timeAxisMin = Math.floor(minTime) - 1 // 最小时间前推1小时
        timeAxisMax = Math.ceil(maxTime) + 1    // 最大时间后推1小时
        
        // 确保范围合理（至少4小时，不超过18小时）
        if (timeAxisMax - timeAxisMin < 4) {
          timeAxisMin = Math.floor(minTime) - 2
          timeAxisMax = Math.ceil(maxTime) + 2
        }
        
        // 计算合适的刻度间隔
        var timeRange = timeAxisMax - timeAxisMin
        if (timeRange <= 6) {
          timeAxisStep = 1
        } else if (timeRange <= 12) {
          timeAxisStep = 2
        } else {
          timeAxisStep = 3
        }
        
        // 调整刻度起点为整数小时
        timeAxisMin = Math.floor(timeAxisMin)
        timeAxisMax = Math.ceil(timeAxisMax)
      } else {
        // 默认时间范围
        timeAxisMin = 6
        timeAxisMax = 22
        timeAxisStep = 2
      }
      
      // 绘制左侧Y轴刻度和网格线（上下班时间：自适应范围）
      ctx.fillStyle = '#666666'
      ctx.font = '9px sans-serif'
      for (var i = timeAxisMin; i <= timeAxisMax; i += timeAxisStep) {
        var y = canvasHeight - padding - ((i - timeAxisMin) / (timeAxisMax - timeAxisMin)) * chartHeight
        ctx.fillText(i + ':00', 3, y + 3)
        
        // 绘制网格线
        if (i > timeAxisMin) {
          ctx.strokeStyle = '#f0f0f0'
          ctx.lineWidth = 0.5
          ctx.beginPath()
          ctx.moveTo(padding, y)
          ctx.lineTo(canvasWidth - rightPadding + 20, y)
          ctx.stroke()
        }
      }

      // 计算工作时长数据的自适应刻度范围
      var workHoursData = chartData.workHoursData.filter(h => h !== null)
      var maxWorkHours = Math.max(...workHoursData, 10)
      var minWorkHours = Math.min(...workHoursData, 0)
      
      // 自适应刻度范围，让数据显示更合理
      var workAxisMin = 0 // 确保工作时长从0开始，避免负数柱状图
      var workAxisMax, workAxisStep
      
      var range = maxWorkHours - workAxisMin
      if (range <= 4) {
        // 小范围：最大值+1小时余量
        workAxisMax = Math.max(maxWorkHours + 1, 4)
        workAxisStep = 0.5
      } else if (range <= 8) {
        // 中等范围：最大值+2小时余量
        workAxisMax = Math.max(maxWorkHours + 2, 8)
        workAxisStep = 1
      } else {
        // 大范围：最大值+3小时余量
        workAxisMax = Math.max(maxWorkHours + 3, 12)
        workAxisStep = 2
      }
      
      // 向上取整到合适的刻度值
      if (workAxisStep === 0.5) {
        workAxisMax = Math.ceil(workAxisMax * 2) / 2
      } else if (workAxisStep === 1) {
        workAxisMax = Math.ceil(workAxisMax)
      } else {
        workAxisMax = Math.ceil(workAxisMax / 2) * 2
      }
      
      // 绘制右侧Y轴刻度（工作时长：自适应范围）
      ctx.fillStyle = '#007aff' // 蓝色，对应柱状图颜色
      ctx.font = '9px sans-serif'
      for (var h = workAxisMin; h <= workAxisMax; h += workAxisStep) {
        var y = canvasHeight - padding - ((h - workAxisMin) / (workAxisMax - workAxisMin)) * chartHeight
        ctx.fillText(h + 'h', canvasWidth - rightPadding + 25, y + 3) // 使用新的右边距
      }

      // 绘制X轴刻度（日期）
      ctx.fillStyle = '#666666'
      ctx.font = '8px sans-serif' // 稍微缩小字体以适应更多信息
      var step = Math.ceil(chartData.dates.length / 8) // 最多显示8个标签
      for (var j = 0; j < chartData.dates.length; j += step) {
        var x = padding + (j / (chartData.dates.length - 1)) * chartWidth
        ctx.save()
        
        // 处理包含换行的日期标签
        var dateLabel = chartData.dates[j]
        if (dateLabel.includes('\n')) {
          var lines = dateLabel.split('\n')
          ctx.translate(x, canvasHeight - padding + 20)
          ctx.rotate(-Math.PI / 6) // 减小旋转角度到30度
          ctx.fillText(lines[0], 0, 0) // 第一行
          ctx.fillText(lines[1], 0, 10) // 第二行
        } else {
          ctx.translate(x, canvasHeight - padding + 15)
          ctx.rotate(-Math.PI / 4) // 旋转45度避免重叠
          ctx.fillText(dateLabel, 0, 0)
        }
        ctx.restore()
      }

      // 绘制工作时长柱状图（背景层）
      if (chartData.workHoursData && workAxisMin !== undefined) {
        var barWidth = chartWidth / chartData.dates.length * 0.6 // 柱子宽度
        
        for (var b = 0; b < chartData.workHoursData.length; b++) {
          if (chartData.workHoursData[b] !== null) {
            var x = padding + (b / (chartData.dates.length - 1)) * chartWidth - barWidth / 2
            var height = (chartData.workHoursData[b] / workAxisMax) * chartHeight // 从0开始计算高度
            var y = canvasHeight - padding - height
            
            // 绘制柱子
            ctx.fillStyle = 'rgba(0, 122, 255, 0.4)' // 增加透明度
            ctx.fillRect(x, y, barWidth, height)
          }
        }
      }

      // 绘制加班时长柱状图（叠加层）
      if (chartData.overtimeHoursData && chartData.overtimeHoursData.length > 0) {
        var overtimeBarWidth = chartWidth / chartData.dates.length * 0.3 // 加班柱子宽度较小
        
        for (var ob = 0; ob < chartData.overtimeHoursData.length; ob++) {
          if (chartData.overtimeHoursData[ob] > 0) {
            var ox = padding + (ob / (chartData.dates.length - 1)) * chartWidth + chartWidth / chartData.dates.length * 0.3 // 叠加在主工作时长旁边
            var oheight = (chartData.overtimeHoursData[ob] / workAxisMax) * chartHeight
            var oy = canvasHeight - padding - oheight
            
            // 绘制加班柱子
            ctx.fillStyle = 'rgba(255, 107, 53, 0.6)' // 橙色，透明度更高
            ctx.fillRect(ox, oy, overtimeBarWidth, oheight)
          }
        }
      }

      // 绘制上班时间折线
      var validClockInPoints = []
      for (var k = 0; k < chartData.clockInData.length; k++) {
        if (chartData.clockInData[k] !== null) {
          validClockInPoints.push({
            x: padding + (k / (chartData.dates.length - 1)) * chartWidth,
            y: canvasHeight - padding - ((chartData.clockInData[k] - timeAxisMin) / (timeAxisMax - timeAxisMin)) * chartHeight
          })
        }
      }

      if (validClockInPoints.length > 0) {
        // 绘制折线
        ctx.strokeStyle = '#1aad19'
        ctx.lineWidth = 2
        ctx.beginPath()
        this.drawSmoothLine(ctx, validClockInPoints)
        ctx.stroke()

        // 数据点较密时隐藏圆点，避免重叠成一团
        if (validClockInPoints.length <= 40) {
          ctx.fillStyle = '#1aad19'
          const dotRadius = validClockInPoints.length > 20 ? 2.5 : 4
          for (var q = 0; q < validClockInPoints.length; q++) {
            ctx.beginPath()
            ctx.arc(validClockInPoints[q].x, validClockInPoints[q].y, dotRadius, 0, 2 * Math.PI)
            ctx.fill()
          }
        }
      }

      // 绘制下班时间折线
      var validClockOutPoints = []
      for (var m = 0; m < chartData.clockOutData.length; m++) {
        if (chartData.clockOutData[m] !== null) {
          validClockOutPoints.push({
            x: padding + (m / (chartData.dates.length - 1)) * chartWidth,
            y: canvasHeight - padding - ((chartData.clockOutData[m] - timeAxisMin) / (timeAxisMax - timeAxisMin)) * chartHeight
          })
        }
      }

      if (validClockOutPoints.length > 0) {
        // 绘制折线
        ctx.strokeStyle = '#e64340'
        ctx.lineWidth = 2
        ctx.beginPath()
        this.drawSmoothLine(ctx, validClockOutPoints)
        ctx.stroke()

        // 数据点较密时隐藏圆点，避免重叠成一团
        if (validClockOutPoints.length <= 40) {
          ctx.fillStyle = '#e64340'
          const dotRadius = validClockOutPoints.length > 20 ? 2.5 : 4
          for (var s = 0; s < validClockOutPoints.length; s++) {
            ctx.beginPath()
            ctx.arc(validClockOutPoints[s].x, validClockOutPoints[s].y, dotRadius, 0, 2 * Math.PI)
            ctx.fill()
          }
        }
      }
    } catch (error) {
      console.error('绘制图表失败:', error)
      wx.showToast({
        title: '图表绘制失败',
        icon: 'none'
      })
    }
  },

  // ===== 工作时间热力图 =====

  // 切换热力图独立锁定
  onHeatmapLockChange(e) {
    this.setData({ heatmapLocked: e.detail.value }, () => this.buildHeatmap())
  },

  // 跟随全局范围时的热力图范围
  computeHeatmapFollowRange() {
    const g = this.computeGlobalRange()
    return {
      start: g.start,
      end: g.end,
      days: g.days,
      title: `${this.shortDate(g.start)} - ${this.shortDate(g.end)} · ${g.days}天`,
      canNext: false
    }
  },

  // 构建热力图数据（跟随全局范围，或独立锁定范围）
  buildHeatmap() {
    const range = this.data.heatmapLocked
      ? this.computeHeatmapRange()
      : this.computeHeatmapFollowRange()
    const allRecords = wx.getStorageSync('clockRecords') || []
    const recordMap = new Map()
    allRecords.forEach(record => {
      if (record && record.date) {
        recordMap.set(record.date, record)
      }
    })

    const todayStr = this.formatDate(new Date())
    const startDate = range.start
    const endDate = range.end

    // 第一遍：收集范围内每天的工时，用于计算自适应色阶
    const dayData = []
    const cursor = new Date(startDate)
    while (cursor <= endDate) {
      const dateStr = this.formatDate(cursor)
      const record = recordMap.get(dateStr)
      let hours = 0

      if (record && Array.isArray(record.periods)) {
        record.periods.forEach(period => {
          if (period.duration) {
            const [h, m, s] = period.duration.split(':').map(Number)
            hours += h + m / 60 + s / 3600
          }
        })
      }

      dayData.push({
        date: dateStr,
        day: cursor.getDate(),
        hours: Math.round(hours * 100) / 100,
        isToday: dateStr === todayStr
      })
      cursor.setDate(cursor.getDate() + 1)
    }

    // 根据当前范围的实际分布动态生成色阶
    const levels = this.buildHeatmapLevels(dayData.map(d => d.hours).filter(h => h > 0))

    // 第二遍：生成周网格与摘要
    const weeks = []
    let currentWeek = []
    let lastMonthLabel = -1
    const summary = { days: 0, totalHours: 0, maxHours: 0, maxDate: '', overloadDays: 0 }

    // 补齐范围起始周的空白（周一作为第一列）
    const firstWeekday = (startDate.getDay() + 6) % 7
    for (let i = 0; i < firstWeekday; i++) {
      currentWeek.push({ isEmpty: true, level: 0 })
    }

    dayData.forEach(day => {
      const level = this.getHeatLevel(day.hours, levels)

      if (day.hours > 0) {
        summary.days++
        summary.totalHours += day.hours
        if (levels.overloadHours !== null && day.hours >= levels.overloadHours) {
          summary.overloadDays++
        }
        if (day.hours > summary.maxHours) {
          summary.maxHours = day.hours
          summary.maxDate = day.date
        }
      }

      currentWeek.push({
        date: day.date,
        day: day.day,
        hours: day.hours,
        level: level,
        isEmpty: false,
        isToday: day.isToday
      })

      if (currentWeek.length === 7) {
        const weekMonth = this.getWeekMonth(currentWeek)
        weeks.push({
          monthLabel: weekMonth && weekMonth !== lastMonthLabel ? weekMonth + '月' : '',
          cells: currentWeek
        })
        if (weekMonth) lastMonthLabel = weekMonth
        currentWeek = []
      }
    })

    // 补齐最后一周
    if (currentWeek.length > 0) {
      while (currentWeek.length < 7) {
        currentWeek.push({ isEmpty: true, level: 0 })
      }
      weeks.push({ monthLabel: '', cells: currentWeek })
    }

    // 图例随实际档数动态生成
    const legend = [0]
    for (let i = 1; i <= levels.thresholds.length; i++) {
      legend.push(i)
    }
    if (levels.overloadHours !== null) {
      legend.push(9)
    }

    this.setData({
      heatmap: {
        title: range.title,
        subtitle: this.data.heatmapLocked
          ? `独立范围 · 共 ${range.days} 天 · 点击箭头平移`
          : `跟随全局范围 · 共 ${range.days} 天`,
        weekdays: ['一', '二', '三', '四', '五', '六', '日'],
        weeks: weeks,
        legend: legend,
        canNext: range.canNext,
        summary: {
          days: summary.days,
          totalHours: this.formatHours(summary.totalHours),
          avgHours: this.formatHours(summary.days ? summary.totalHours / summary.days : 0),
          maxHours: this.formatHours(summary.maxHours),
          maxDate: summary.maxDate ? this.formatDateStr(summary.maxDate) : '--',
          minHours: this.formatHours(levels.minHours),
          medianHours: this.formatHours(levels.medianHours),
          levelCount: levels.thresholds.length,
          overloadHours: levels.overloadHours !== null ? this.formatHours(levels.overloadHours) : '',
          overloadDays: summary.overloadDays
        }
      }
    })
  },

  // 根据实际工时分布动态生成色阶阈值（最多 8 档）+ 显著超长判定
  buildHeatmapLevels(hoursList) {
    const MAX_LEVEL = 8
    const empty = {
      thresholds: [],
      overloadHours: null,
      minHours: 0,
      medianHours: 0,
      maxHours: 0
    }
    if (hoursList.length === 0) return empty

    const sorted = [...hoursList].sort((a, b) => a - b)
    const minHours = sorted[0]
    const maxHours = sorted[sorted.length - 1]
    const medianHours = sorted[Math.floor(sorted.length / 2)]

    // 线性插值分位数
    const quantile = (p) => {
      const idx = (sorted.length - 1) * p
      const low = Math.floor(idx)
      const high = Math.ceil(idx)
      return sorted[low] + (sorted[high] - sorted[low]) * (idx - low)
    }

    const unique = []
    sorted.forEach(v => {
      if (unique.length === 0 || v !== unique[unique.length - 1]) unique.push(v)
    })

    let thresholds
    if (unique.length <= MAX_LEVEL) {
      // 不同工时值不多时，每个值单独一档，区分度最高且相同值不会异色
      thresholds = unique.slice()
    } else {
      // 值较多时按分位数切 8 档，每档天数大致均衡，避免扎堆
      const raw = []
      for (let i = 1; i <= MAX_LEVEL; i++) {
        raw.push(Math.round(quantile(i / MAX_LEVEL) * 100) / 100)
      }
      // 去掉过密边界（最小间隔 0.25 小时），避免色阶断层
      thresholds = []
      raw.forEach(value => {
        if (thresholds.length === 0 || value - thresholds[thresholds.length - 1] >= 0.25) {
          thresholds.push(value)
        }
      })
    }

    // 显著超长：箱线图离群规则 Q3 + 1.5*IQR，且不低于 10 小时
    const q1 = quantile(0.25)
    const q3 = quantile(0.75)
    const outlier = Math.max(10, q3 + 1.5 * (q3 - q1))
    const overloadHours = (maxHours >= outlier && maxHours >= quantile(0.9))
      ? Math.round(outlier * 10) / 10
      : null

    return { thresholds, overloadHours, minHours, medianHours, maxHours }
  },

  // 按动态阈值取色阶等级：0 无记录 / 1-8 蓝 / 9 超长(红)
  getHeatLevel(hours, levels) {
    if (hours <= 0) return 0
    if (levels.overloadHours !== null && hours >= levels.overloadHours) return 9

    const t = levels.thresholds
    if (t.length === 0) return 1
    for (let i = 0; i < t.length; i++) {
      if (hours <= t[i] + 0.001) return i + 1
    }
    return Math.min(8, t.length)
  },

  // 优先取该周内的「1日」标注新月，否则取第一个有效日期所属月份
  getWeekMonth(cells) {
    for (const cell of cells) {
      if (!cell.isEmpty && cell.day === 1) {
        return Number(cell.date.split('/')[1])
      }
    }
    for (const cell of cells) {
      if (!cell.isEmpty && cell.date) {
        return Number(cell.date.split('/')[1])
      }
    }
    return null
  },

  // 小时数格式化为「X小时Y分」
  formatHours(hours) {
    if (!hours) return '0小时'
    let h = Math.floor(hours)
    let m = Math.round((hours - h) * 60)
    if (m === 60) {
      h++
      m = 0
    }
    return m > 0 ? `${h}小时${m}分` : `${h}小时`
  },

  // 时长字符串格式化
  durationToText(duration) {
    if (!duration) return '进行中'
    const [h, m] = duration.split(':').map(Number)
    if (h > 0 && m > 0) return `${h}小时${m}分`
    if (h > 0) return `${h}小时`
    return `${m}分钟`
  },

  // 热力图独立锁定时的范围计算
  computeHeatmapRange() {
    const type = this.data.heatmapRangeType
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const clamp = d => (d > today ? new Date(today) : d)
    let start
    let end
    let title

    if (type === 'custom') {
      start = this.parseDateStr(this.data.heatmapCustomStart)
      end = clamp(this.parseDateStr(this.data.heatmapCustomEnd))
      if (start > end) start = new Date(end)
    } else if (type === 'year') {
      const y = this.parseDateStr(this.data.heatmapAnchor).getFullYear()
      start = new Date(y, 0, 1)
      end = clamp(new Date(y, 11, 31))
      title = `${y} 年 1-${end.getMonth() + 1} 月`
    } else {
      const span = type === '90d' ? 90 : 30
      end = clamp(this.parseDateStr(this.data.heatmapAnchor))
      start = new Date(end)
      start.setDate(start.getDate() - (span - 1))
    }

    start = new Date(start.getFullYear(), start.getMonth(), start.getDate())
    end = new Date(end.getFullYear(), end.getMonth(), end.getDate())
    const days = Math.round((end - start) / 86400000) + 1

    if (!title) {
      title = `${this.shortDate(start)} - ${this.shortDate(end)} · ${days}天`
    }

    const anchorDate = this.parseDateStr(this.data.heatmapAnchor)
    return {
      start,
      end,
      days,
      title,
      canNext: anchorDate < today
    }
  },

  // 按范围长度整体平移（-1 向前 / 1 向后）
  shiftHeatmap(direction) {
    const type = this.data.heatmapRangeType
    const range = this.computeHeatmapRange()
    const spanDays = Math.round((range.end - range.start) / 86400000) + 1
    const today = new Date()
    let anchor = this.parseDateStr(this.data.heatmapAnchor)

    if (type === 'year') {
      anchor = new Date(anchor.getFullYear() + direction, 11, 31)
    } else {
      anchor.setDate(anchor.getDate() + direction * spanDays)
    }
    if (anchor > today) anchor = today

    const updates = { heatmapAnchor: this.formatDate(anchor) }
    if (type === 'custom') {
      const newStart = new Date(anchor)
      newStart.setDate(newStart.getDate() - (spanDays - 1))
      updates.heatmapCustomStart = this.formatDate(newStart).replace(/\//g, '-')
      updates.heatmapCustomEnd = this.formatDate(anchor).replace(/\//g, '-')
    }

    this.setData(updates, () => this.buildHeatmap())
  },

  prevHeatmap() {
    this.shiftHeatmap(-1)
  },

  nextHeatmap() {
    if (this.data.heatmap.canNext) {
      this.shiftHeatmap(1)
    }
  },

  // 切换范围类型
  onHeatmapRangeChange(e) {
    const index = Number(e.detail.value)
    const type = this.data.heatmapRangeTypes[index]
    this.setData({
      heatmapRangeIndex: index,
      heatmapRangeLabel: this.data.heatmapRangeNames[index],
      heatmapRangeType: type,
      heatmapIsCustom: type === 'custom',
      heatmapAnchor: this.formatDate(new Date())
    }, () => this.buildHeatmap())
  },

  // 自定义范围：修改开始日期
  onHeatmapStartChange(e) {
    const start = e.detail.value
    let end = this.data.heatmapCustomEnd
    if (start > end) end = start
    this.setData({
      heatmapCustomStart: start,
      heatmapCustomEnd: end,
      heatmapAnchor: end.replace(/-/g, '/')
    }, () => this.buildHeatmap())
  },

  // 自定义范围：修改结束日期
  onHeatmapEndChange(e) {
    const end = e.detail.value
    let start = this.data.heatmapCustomStart
    if (start > end) start = end
    this.setData({
      heatmapCustomStart: start,
      heatmapCustomEnd: end,
      heatmapAnchor: end.replace(/-/g, '/')
    }, () => this.buildHeatmap())
  },

  // 点击格子查看当日详情
  onHeatCellTap(e) {
    const date = e.currentTarget.dataset.date
    if (!date) return

    const records = wx.getStorageSync('clockRecords') || []
    const record = records.find(r => r.date === date)
    const dateObj = new Date(date)
    const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
    const periods = []
    let mainSeconds = 0
    let overtimeSeconds = 0

    if (record && Array.isArray(record.periods)) {
      record.periods.forEach((period, index) => {
        const [h, m, s] = (period.duration || '00:00:00').split(':').map(Number)
        const seconds = h * 3600 + m * 60 + s
        const isOvertime = period.type === 'overtime'
        if (isOvertime) {
          overtimeSeconds += seconds
        } else {
          mainSeconds += seconds
        }

        const clockIn = period.clockIn ? this.formatTimeForDisplay(period.clockIn) : '--:--'
        const clockOut = period.clockOut ? this.formatTimeForDisplay(period.clockOut) : '进行中'
        periods.push({
          indexText: String(index + 1).padStart(2, '0'),
          typeText: isOvertime ? '加班' : '主时段',
          typeClass: isOvertime ? 'overtime' : 'main',
          timeRange: `${clockIn} → ${clockOut}`,
          duration: this.durationToText(period.duration)
        })
      })
    }

    this.setData({
      dayDetail: {
        show: true,
        dateText: `${dateObj.getMonth() + 1}月${dateObj.getDate()}日`,
        weekText: weekDays[dateObj.getDay()],
        fullDate: date,
        periods: periods,
        totalText: this.formatHours((mainSeconds + overtimeSeconds) / 3600),
        mainText: this.formatHours(mainSeconds / 3600),
        overtimeText: this.formatHours(overtimeSeconds / 3600),
        hasOvertime: overtimeSeconds > 0,
        hasData: periods.length > 0
      }
    })

    // 记录待联动的日期：弹窗关闭、渲染层恢复后再定位折线图窗口，
    // 避免遮罩显示期间重绘原生 canvas 导致真机渲染异常
    this.pendingFocusDate = (this.data.chartWindowEnabled && this.fullChartData) ? date : null
  },

  closeDayDetail() {
    this.setData({ 'dayDetail.show': false }, () => {
      // 等弹窗节点移除、布局恢复一帧后再操作 canvas
      setTimeout(() => {
        this.drawChart()
        this.applyPendingFocus()
      }, 100)
    })
  },

  // 关闭弹窗后再把折线图局部放大窗口定位到所点日期附近
  applyPendingFocus() {
    const date = this.pendingFocusDate
    this.pendingFocusDate = null
    if (!date || !this.data.chartWindowEnabled || !this.fullChartData) return

    const index = this.fullChartData.fullDates.indexOf(date)
    if (index < 0) return
    const half = Math.floor(this.data.chartWindowSize / 2)
    this.applyChartWindow(index - half)
  },

  // 阻止点击面板时冒泡到遮罩
  noop() {},

  // 分享给好友
  onShareAppMessage() {
    return {
      title: '劳动时间记录小程序 - 记录工作时间',
      path: '/pages/stats/stats',
      imageUrl: ''
    }
  },

  // 分享到朋友圈
  onShareTimeline() {
    return {
      title: '劳动时间记录小程序 - 记录工作时间',
      imageUrl: ''
    }
  }
})