const express = require('express');
const axios = require('axios');
const crypto = require('crypto');
const app = express();
const PORT = 3000;

// ====== 配置区：替换成你的企业微信信息 ======
const CONFIG = {
  corpId: 'ww410c407cbe471f30',           // 企业ID
  agentId: '1000028',     // 自建应用的AgentId
  corpSecret: 'TAXdk-dGzmRfTMH6318yj-KWPzOq8dMbFl0KEakS39Q' // 自建应用的Secret
};
// ==========================================

// 缓存 access_token 和 ticket（有效期7200秒）
let tokenCache = { token: null, expiresAt: 0 };
let jsapiTicketCache = { ticket: null, expiresAt: 0 };
let agentTicketCache = { ticket: null, expiresAt: 0 };

// 获取 access_token
async function getAccessToken() {
  if (tokenCache.token && Date.now() < tokenCache.expiresAt) {
    return tokenCache.token;
  }
  const url = `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${CONFIG.corpId}&corpsecret=${CONFIG.corpSecret}`;
  const res = await axios.get(url);
  if (res.data.errcode !== 0) throw new Error(`获取token失败: ${res.data.errmsg}`);
  tokenCache = {
    token: res.data.access_token,
    expiresAt: Date.now() + (res.data.expires_in - 60) * 1000 // 提前60秒过期
  };
  return res.data.access_token;
}

// 获取 jsapi_ticket（用于 wx.config）
async function getJsapiTicket() {
  if (jsapiTicketCache.ticket && Date.now() < jsapiTicketCache.expiresAt) {
    return jsapiTicketCache.ticket;
  }
  const token = await getAccessToken();
  const url = `https://qyapi.weixin.qq.com/cgi-bin/get_jsapi_ticket?access_token=${token}`;
  const res = await axios.get(url);
  if (res.data.errcode !== 0) throw new Error(`获取jsapi_ticket失败: ${res.data.errmsg}`);
  jsapiTicketCache = {
    ticket: res.data.ticket,
    expiresAt: Date.now() + (res.data.expires_in - 60) * 1000
  };
  return res.data.ticket;
}

// 获取 agent_jsapi_ticket（用于 wx.agentConfig）
async function getAgentJsapiTicket() {
  if (agentTicketCache.ticket && Date.now() < agentTicketCache.expiresAt) {
    return agentTicketCache.ticket;
  }
  const token = await getAccessToken();
  const url = `https://qyapi.weixin.qq.com/cgi-bin/ticket/get?access_token=${token}&type=agent_config`;
  const res = await axios.get(url);
  if (res.data.errcode !== 0) throw new Error(`获取agent_ticket失败: ${res.data.errmsg}`);
  agentTicketCache = {
    ticket: res.data.ticket,
    expiresAt: Date.now() + (res.data.expires_in - 60) * 1000
  };
  return res.data.ticket;
}

// SHA1 签名
function sha1(str) {
  return crypto.createHash('sha1').update(str).digest('hex');
}

// 生成随机字符串
function randomStr(len = 16) {
  return crypto.randomBytes(len).toString('hex');
}

// ====== API 路由 ======

// 1. 获取 wx.config 和 wx.agentConfig 的签名配置
app.get('/api/signature', async (req, res) => {
  try {
    let url = req.query.url;
    if (!url) return res.status(400).json({ error: '缺少url参数' });

    // 去掉 # 及其后部分
    url = url.split('#')[0];
    // URL中的 [] 要转义
    url = url.replace(/\[/g, '%5B').replace(/\]/g, '%5D');

    const [jsapiTicket, agentTicket] = await Promise.all([
      getJsapiTicket(),
      getAgentJsapiTicket()
    ]);

    const timestamp = Math.floor(Date.now() / 1000);
    const nonceStr = randomStr();

    // wx.config 签名
    const signStr1 = `jsapi_ticket=${jsapiTicket}&noncestr=${nonceStr}&timestamp=${timestamp}&url=${url}`;
    const signature = sha1(signStr1);

    // wx.agentConfig 签名
    const signStr2 = `jsapi_ticket=${agentTicket}&noncestr=${nonceStr}&timestamp=${timestamp}&url=${url}`;
    const agentSignature = sha1(signStr2);

    res.json({
      corpid: CONFIG.corpId,
      agentid: CONFIG.agentId,
      timestamp: String(timestamp),
      nonceStr,
      signature,
      agentSignature
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. 获取业务选项列表（这里模拟从数据库查询数据）
//    实际使用时替换为从你自己的系统查询
app.get('/api/options', async (req, res) => {
  // 模拟数据：假设这是从你们ERP/CRM系统查出来的数据
  const options = [
    { key: 'dept_001', value: '综合部' },
    { key: 'dept_002', value: '销售部' },
    { key: 'dept_003', value: '财务部' },
    { key: 'dept_004', value: '技术部' },
    { key: 'dept_005', value: '人事部' },
    { key: 'dept_006', value: '采购部' },
    { key: 'dept_007', value: '生产部' },
    { key: 'dept_008', value: '质检部' },
    { key: 'dept_009', value: '仓储部' },
    { key: 'dept_010', value: '物流部' }
  ];
  res.json({ code: 0, data: options });
});

// 静态文件服务（前端页面）
app.use(express.static('public'));

app.listen(PORT, () => {
  console.log(`外部选项服务已启动: http://localhost:${PORT}`);
});