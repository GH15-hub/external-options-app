(function() {
  'use strict';

  // ====== 状态管理 ======
  const state = {
    key: '',                    // 从URL获取的key
    selectorType: 'single',     // single / multi
    allOptions: [],             // 所有可选列表
    selectedKeys: new Set(),    // 已选的key集合
    isInitialized: false        // SDK是否初始化完成
  };

  // DOM引用
  const $ = (id) => document.getElementById(id);
  const optionList = $('optionList');
  const searchInput = $('searchInput');
  const confirmBtn = $('confirmBtn');
  const loading = $('loading');
  const pageTitle = $('pageTitle');
  const selectHint = $('selectHint');

  // ====== 工具函数 ======
  function getUrlParams() {
    const params = {};
    const search = window.location.search.substring(1);
    search.split('&').forEach(pair => {
      const [k, v] = pair.split('=');
      if (k) params[decodeURIComponent(k)] = decodeURIComponent(v || '');
    });
    return params;
  }

  // ====== 渲染选项列表 ======
  function renderOptions(filterText = '') {
    const filtered = filterText
      ? state.allOptions.filter(item => item.value.includes(filterText))
      : state.allOptions;

    if (filtered.length === 0) {
      optionList.innerHTML = '<div class="empty-state">无匹配选项</div>';
      updateConfirmBtn();
      return;
    }

    optionList.innerHTML = filtered.map(item => {
      const selected = state.selectedKeys.has(item.key);
      return `
        <div class="option-item ${selected ? 'selected' : ''}" data-key="${item.key}">
          <div class="checkbox"></div>
          <span class="label">${item.value}</span>
        </div>
      `;
    }).join('');

    updateConfirmBtn();
  }

  // ====== 切换选中状态 ======
  function toggleOption(key) {
    if (!state.isInitialized) return;

    if (state.selectorType === 'single') {
      // 单选：只保留当前一个
      state.selectedKeys.clear();
      state.selectedKeys.add(key);
    } else {
      // 多选：切换
      if (state.selectedKeys.has(key)) {
        state.selectedKeys.delete(key);
      } else {
        if (state.selectedKeys.size >= 300) {
          alert('最多选择300个');
          return;
        }
        state.selectedKeys.add(key);
      }
    }
    renderOptions(searchInput.value);
  }

  // ====== 更新确认按钮状态 ======
  function updateConfirmBtn() {
    confirmBtn.disabled = state.selectedKeys.size === 0;
    const count = state.selectedKeys.size;
    confirmBtn.textContent = count > 0 ? `确认选择（${count}项）` : '确认选择';
  }

  // ====== 保存选择结果 ======
  function saveSelection() {
    if (state.selectedKeys.size === 0) return;

    const selectedData = Array.from(state.selectedKeys).map(key => {
      const item = state.allOptions.find(o => o.key === key);
      return { key: item.key, value: item.value };
    });

    ww.saveApprovalSelectedItems({
      key: state.key,
      selectedData: selectedData,
      success: function(res) {
        // 保存成功，页面会自动关闭返回审批单
      },
      fail: function(err) {
        alert('保存失败，请重试');
        console.error('saveApprovalSelectedItems失败', err);
      }
    });
  }

  // ====== 主流程 ======
  async function init() {
    loading.classList.remove('hidden');

    try {
      // 1. 解析URL参数
      const params = getUrlParams();
      state.key = params.key || '';
      state.selectorType = params.selectorType || 'single';
      pageTitle.textContent = state.selectorType === 'single' ? '请选择一项' : '请选择（可多选）';
      selectHint.textContent = state.selectorType === 'single' ? '单选' : '多选';

      if (!state.key) {
        throw new Error('缺少key参数');
      }

      // 2. 获取签名配置
      const fullUrl = window.location.href.split('#')[0];
      const sigRes = await fetch(`/api/signature?url=${encodeURIComponent(fullUrl)}`);
      const config = await sigRes.json();

      if (config.error) throw new Error(config.error);

      // 3. 初始化 wx.config
      wx.config({
        beta: true,
        debug: false,
        appId: config.corpid,
        timestamp: config.timestamp,
        nonceStr: config.nonceStr,
        signature: config.signature,
        jsApiList: ['agentConfig', 'saveApprovalSelectedItems', 'getApprovalSelectedItems']
      });

      // 4. wx.ready 后调用 agentConfig
      wx.ready(function() {
        wx.agentConfig({
          corpid: config.corpid,
          agentid: config.agentid,
          timestamp: config.timestamp,
          nonceStr: config.nonceStr,
          signature: config.agentSignature,
          jsApiList: ['saveApprovalSelectedItems', 'getApprovalSelectedItems'],
          success: function() {
            state.isInitialized = true;
            // 5. 获取已选数据
            ww.getApprovalSelectedItems({
              key: state.key,
              success: function(res) {
                if (res.selectedData) {
                  try {
                    const items = typeof res.selectedData === 'string'
                      ? JSON.parse(res.selectedData)
                      : res.selectedData;
                    items.forEach(item => state.selectedKeys.add(item.key));
                  } catch(e) {
                    console.warn('解析已选数据失败', e);
                  }
                }
                // 6. 加载选项列表
                loadOptions();
              },
              fail: function() {
                loadOptions();
              }
            });
          },
          fail: function(res) {
            if (res.errMsg && res.errMsg.indexOf('function not exist') > -1) {
              alert('企业微信版本过低，请升级至4.0.18以上版本');
            } else {
              alert('SDK初始化失败，请重试');
            }
            loading.classList.add('hidden');
          }
        });
      });

      wx.error(function(err) {
        console.error('wx.config失败', err);
        alert('JS-SDK配置失败');
        loading.classList.add('hidden');
      });

    } catch (err) {
      alert('初始化失败: ' + err.message);
      loading.classList.add('hidden');
    }
  }

  // ====== 加载选项列表 ======
  async function loadOptions() {
    try {
      const res = await fetch('/api/options');
      const result = await res.json();
      if (result.code === 0) {
        state.allOptions = result.data;
        renderOptions();
      } else {
        throw new Error(result.error || '获取选项失败');
      }
    } catch (err) {
      optionList.innerHTML = `<div class="empty-state">加载失败: ${err.message}</div>`;
    } finally {
      loading.classList.add('hidden');
    }
  }

  // ====== 事件绑定 ======

  // 选项点击（事件委托）
  optionList.addEventListener('click', function(e) {
    const item = e.target.closest('.option-item');
    if (item) {
      toggleOption(item.dataset.key);
    }
  });

  // 搜索过滤
  searchInput.addEventListener('input', function() {
    renderOptions(this.value);
  });

  // 确认按钮
  confirmBtn.addEventListener('click', saveSelection);

  // ====== 启动 ======
  document.addEventListener('DOMContentLoaded', init);
})();