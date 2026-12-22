# API接口设计

## 基础配置
- Base URL: https://your-domain.com/api
- 认证方式：微信小程序登录获取session_key

## 接口列表

### 1. 用户登录
**POST** `/auth/login`
```json
{
  "code": "wx.login()获取的code"
}
```
返回：
```json
{
  "success": true,
  "data": {
    "token": "用户token",
    "userInfo": {
      "id": 1,
      "openid": "xxx",
      "nickname": "用户昵称"
    }
  }
}
```

### 2. 获取打卡记录
**GET** `/records`
参数：
- date: 日期（可选，默认今日）
- startDate: 开始日期（可选）
- endDate: 结束日期（可选）

返回：
```json
{
  "success": true,
  "data": {
    "records": [
      {
        "id": 1,
        "date": "2024/01/01",
        "periods": [...],
        "totalWorkTime": "08:30:00"
      }
    ]
  }
}
```

### 3. 保存打卡记录
**POST** `/records`
```json
{
  "date": "2024/01/01",
  "periods": [...],
  "totalWorkTime": "08:30:00"
}
```

### 4. 同步本地数据
**POST** `/sync/upload`
```json
{
  "records": [...] // 本地所有记录
}
```

### 5. 下载数据用于本地备份
**GET** `/sync/download`

## 数据同步策略

### 首次使用流程
1. 用户打开小程序，wx.login()获取code
2. 调用登录接口，获取token和用户信息
3. 检查本地是否有数据
4. 如果有本地数据，调用上传接口同步到服务器
5. 调用下载接口获取服务器数据，与本地合并

### 日常使用流程
1. 每次打卡后，先保存到本地（保证离线可用）
2. 异步上传到服务器
3. 定期（如每天启动时）进行数据同步检查