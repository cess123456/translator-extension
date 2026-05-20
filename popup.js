document.addEventListener('DOMContentLoaded', function() {
  // 硬编码的 Babel Lite Token
  const BABEL_LITE_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoiak84TXd1TXNrd0tPWENjbWlqaThpZ01HQ2NuaWV2UGciLCJ1c2VyX3R5cGUiOiIxIiwibmJmIjoxNzc5MjYxNTY4LCJleHAiOjE3NzkyNjMzNjgsImlhdCI6MTc3OTI2MTU2OCwiaXNzIjoiaW10LWFwaS1nbG9iYWwifQ.CNG8KEhC4QPDUPRknfYz0ryAYhNZrLcM2v1EiW45rLU';
  // Tab 切换
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.dataset.tab;
      tabBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      tabContents.forEach(content => {
        content.classList.remove('active');
        if (content.id === `${tabId}-tab`) {
          content.classList.add('active');
        }
      });
    });
  });

  // ===== 翻译功能 =====
  const inputText = document.getElementById('inputText');
  const resultBox = document.getElementById('resultBox');
  const translateBtn = document.getElementById('translateBtn');
  const clearBtn = document.getElementById('clearBtn');
  const loading = document.getElementById('loading');
  const sourceLang = document.getElementById('sourceLang');
  const targetLang = document.getElementById('targetLang');

  // 语言名称映射
  const langNames = {
    'zh': '中文',
    'en': '英文',
    'ja': '日文',
    'ko': '韩文',
    'fr': '法文',
    'de': '德文',
    'es': '西班牙文',
    'ru': '俄文',
    'auto': '自动检测'
  };

  // API密钥存储
  let apiKeys = {};
  let customModels = [];

  // 翻译函数
  async function translate(text, translator, fromLang, toLang) {
    try {
      const targetLangName = langNames[toLang] || toLang;
      const sourceLangName = langNames[fromLang] || fromLang;

      // 免费翻译服务
      if (translator === 'mymemory') {
        const langPair = `${fromLang === 'auto' ? 'en' : fromLang}|${toLang}`;
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${langPair}`;
        const response = await fetch(url);
        const data = await response.json();
        if (data.responseStatus === 200) {
          return { success: true, text: data.responseData.translatedText };
        }
        return { success: false, error: '翻译失败' };
      }

      if (translator === 'google') {
        const sl = fromLang === 'auto' ? 'auto' : fromLang;
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${toLang}&dt=t&q=${encodeURIComponent(text)}`;
        const response = await fetch(url);
        const data = await response.json();
        if (data && data[0]) {
          const result = data[0].map(item => item[0]).join('');
          return { success: true, text: result };
        }
        return { success: false, error: '翻译失败' };
      }

      if (translator === 'libretranslate') {
        const sl = fromLang === 'auto' ? 'en' : fromLang;
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${toLang}&dt=t&q=${encodeURIComponent(text)}`;
        const response = await fetch(url);
        const data = await response.json();
        if (data && data[0]) {
          const result = data[0].map(item => item[0]).join('');
          return { success: true, text: result };
        }
        return { success: false, error: '翻译失败' };
      }

      if (translator === 'babellite') {
        const sl = fromLang === 'auto' ? 'en' : fromLang;
        try {
          const headers = {
            'Content-Type': 'application/json',
            'Accept': '*/*',
            'Accept-Language': 'zh-CN',
            'x-imt-product-line': 'verify',
            'Authorization': `Bearer ${BABEL_LITE_TOKEN}`
          };
          
          const body = JSON.stringify({
            text: text,
            to: toLang === 'zh' ? 'zh-CN' : toLang
          });
          
          const response = await fetch('https://aigw1.immersivetranslate.com/v1/free/translate', {
            method: 'POST',
            headers: headers,
            body: body
          });
          
          if (!response.ok) {
            const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${toLang}&dt=t&q=${encodeURIComponent(text)}`;
            const fallbackRes = await fetch(url);
            const fallbackData = await fallbackRes.json();
            if (fallbackData && fallbackData[0]) {
              const result = fallbackData[0].map(item => item[0]).join('');
              return { success: true, text: result };
            }
            return { success: false, error: '翻译失败' };
          }
          
          const data = await response.json();
          if (data && data.result) {
            return { success: true, text: data.result };
          } else if (data && data.text) {
            return { success: true, text: data.text };
          } else if (data && data.translated_text) {
            return { success: true, text: data.translated_text };
          } else if (data && data.translation) {
            return { success: true, text: data.translation };
          }
          return { success: false, error: '翻译失败' };
        } catch (e) {
          return { success: false, error: e.message };
        }
      }

      // 需要API密钥的服务
      // 微软翻译
      if (translator === 'microsoft') {
        const key = apiKeys.microsoft;
        if (!key) return { success: false, error: '请先配置微软翻译API密钥' };
        
        const url = 'https://api.cognitive.microsofttranslator.com/translate?api-version=3.0';
        const params = new URLSearchParams();
        params.append('to', toLang === 'zh' ? 'zh-Hans' : toLang);
        if (fromLang !== 'auto') params.append('from', fromLang);
        
        const response = await fetch(`${url}&${params.toString()}`, {
          method: 'POST',
          headers: {
            'Ocp-Apim-Subscription-Key': key,
            'Content-Type': 'application/json',
            'Ocp-Apim-Subscription-Region': 'global'
          },
          body: JSON.stringify([{ text }])
        });
        
        if (!response.ok) return { success: false, error: `API错误: ${response.status}` };
        const data = await response.json();
        if (data && data[0] && data[0].translations && data[0].translations[0]) {
          return { success: true, text: data[0].translations[0].text };
        }
        return { success: false, error: '翻译失败' };
      }

      // GLM-4
      if (translator === 'glm4') {
        const key = apiKeys.glm4;
        if (!key) return { success: false, error: '请先配置GLM-4 API密钥' };
        
        const response = await fetch('https://open.bigmodel.cn/api/paas/v4/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'glm-4-flash',
            messages: [
              { role: 'system', content: '你是一个专业的翻译助手，只返回翻译结果，不做任何解释。' },
              { role: 'user', content: `请将以下文本翻译成${targetLangName}，只返回翻译结果：\n\n${text}` }
            ],
            temperature: 0.3
          })
        });
        
        if (!response.ok) return { success: false, error: `API错误: ${response.status}` };
        const data = await response.json();
        if (data.choices && data.choices[0]) {
          return { success: true, text: data.choices[0].message.content.trim() };
        }
        return { success: false, error: '翻译失败' };
      }

      // 硅基流动
      if (translator === 'siliconflow') {
        const key = apiKeys.siliconflow;
        if (!key) return { success: false, error: '请先配置硅基流动API密钥' };
        
        const response = await fetch('https://api.siliconflow.cn/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'deepseek-ai/DeepSeek-V2.5',
            messages: [
              { role: 'system', content: 'You are a professional translator. Return only the translation.' },
              { role: 'user', content: `Translate to ${targetLangName}. Only return the translation:\n\n${text}` }
            ],
            temperature: 0.3,
            max_tokens: 2048
          })
        });
        
        if (!response.ok) return { success: false, error: `API错误: ${response.status}` };
        const data = await response.json();
        if (data.choices && data.choices[0]) {
          return { success: true, text: data.choices[0].message.content.trim() };
        }
        return { success: false, error: '翻译失败' };
      }

      // 通义千问
      if (translator === 'qwen') {
        const key = apiKeys.qwen;
        if (!key) return { success: false, error: '请先配置通义千问API密钥' };
        
        const response = await fetch('https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'qwen-plus',
            messages: [
              { role: 'system', content: '你是一个专业的翻译助手，只返回翻译结果，不做任何解释。' },
              { role: 'user', content: `请将以下文本翻译成${targetLangName}，只返回翻译结果：\n\n${text}` }
            ],
            temperature: 0.3
          })
        });
        
        if (!response.ok) return { success: false, error: `API错误: ${response.status}` };
        const data = await response.json();
        if (data.choices && data.choices[0]) {
          return { success: true, text: data.choices[0].message.content.trim() };
        }
        return { success: false, error: '翻译失败' };
      }

      // 文心一言
      if (translator === 'wenxin') {
        const key = apiKeys.wenxin;
        const secret = apiKeys.wenxin_secret;
        if (!key || !secret) return { success: false, error: '请先配置文心一言API密钥' };
        
        // 获取access_token
        const tokenRes = await fetch(`https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${key}&client_secret=${secret}`);
        const tokenData = await tokenRes.json();
        if (!tokenData.access_token) return { success: false, error: '获取Token失败' };
        
        const response = await fetch(`https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/completions?access_token=${tokenData.access_token}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: [
              { role: 'system', content: '你是一个专业的翻译助手，只返回翻译结果。' },
              { role: 'user', content: `请将以下文本翻译成${targetLangName}，只返回翻译结果：\n\n${text}` }
            ]
          })
        });
        
        if (!response.ok) return { success: false, error: `API错误: ${response.status}` };
        const data = await response.json();
        if (data.result) {
          return { success: true, text: data.result.trim() };
        }
        return { success: false, error: '翻译失败' };
      }

      // 讯飞星火
      if (translator === 'xunfei') {
        const key = apiKeys.xunfei;
        if (!key) return { success: false, error: '请先配置讯飞星火API密钥' };
        
        const response = await fetch('https://spark-api.xf-yun.com/v3.5/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            header: { app_id: key, uid: 'translator' },
            parameter: { chat: { domain: 'generalv3', temperature: 0.5 } },
            payload: {
              message: {
                text: [
                  { role: 'system', content: '你是一个专业的翻译助手，只返回翻译结果。' },
                  { role: 'user', content: `请将以下文本翻译成${targetLangName}，只返回翻译结果：\n\n${text}` }
                ]
              }
            }
          })
        });
        
        if (!response.ok) return { success: false, error: `API错误: ${response.status}` };
        const data = await response.json();
        if (data.payload && data.payload.choices) {
          const result = data.payload.choices.text[0].content;
          return { success: true, text: result.trim() };
        }
        return { success: false, error: '翻译失败' };
      }

      // Gemini
      if (translator === 'gemini') {
        const key = apiKeys.gemini;
        if (!key) return { success: false, error: '请先配置Gemini API密钥' };
        
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${key}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `Translate from ${sourceLangName} to ${targetLangName}. Only return the translation:\n\n${text}` }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 2048 }
          })
        });
        
        if (!response.ok) return { success: false, error: `API错误: ${response.status}` };
        const data = await response.json();
        if (data.candidates && data.candidates[0]) {
          const result = data.candidates[0].content.parts[0].text;
          return { success: true, text: result.trim() };
        }
        return { success: false, error: '翻译失败' };
      }

      // OpenAI
      if (translator === 'openai') {
        const key = apiKeys.openai;
        const baseURL = apiKeys.openai_baseurl || 'https://api.openai.com/v1';
        if (!key) return { success: false, error: '请先配置OpenAI API密钥' };
        
        const response = await fetch(`${baseURL}/chat/completions`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'gpt-3.5-turbo',
            messages: [
              { role: 'system', content: 'You are a professional translator. Return only the translation.' },
              { role: 'user', content: `Translate from ${sourceLangName} to ${targetLangName}. Only return the translation:\n\n${text}` }
            ],
            temperature: 0.3
          })
        });
        
        if (!response.ok) return { success: false, error: `API错误: ${response.status}` };
        const data = await response.json();
        if (data.choices && data.choices[0]) {
          return { success: true, text: data.choices[0].message.content.trim() };
        }
        return { success: false, error: '翻译失败' };
      }

      // Claude
      if (translator === 'claude') {
        const key = apiKeys.claude;
        if (!key) return { success: false, error: '请先配置Claude API密钥' };
        
        const response = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': key,
            'anthropic-version': '2023-06-01',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'claude-3-haiku-20240307',
            max_tokens: 1024,
            messages: [
              { role: 'user', content: `Translate from ${sourceLangName} to ${targetLangName}. Only return the translation:\n\n${text}` }
            ]
          })
        });
        
        if (!response.ok) return { success: false, error: `API错误: ${response.status}` };
        const data = await response.json();
        if (data.content && data.content[0]) {
          return { success: true, text: data.content[0].text.trim() };
        }
        return { success: false, error: '翻译失败' };
      }

      // 自定义模型
      if (translator.startsWith('custom_')) {
        const modelId = translator;
        const model = customModels.find(m => `custom_${m.id}` === modelId);
        if (!model) return { success: false, error: '未找到自定义模型' };
        
        const key = apiKeys[`custom_${model.id}`];
        if (!key) return { success: false, error: `请先配置 ${model.name} 的API密钥` };
        
        const headers = { 'Content-Type': 'application/json' };
        let endpoint, body;
        
        if (model.apiType === 'openai' || model.apiType === '兼容OpenAI') {
          headers['Authorization'] = `Bearer ${key}`;
          endpoint = `${model.endpoint}/chat/completions`;
          body = {
            model: model.model,
            messages: [
              { role: 'system', content: model.systemPrompt || 'You are a professional translator. Return only the translation.' },
              { role: 'user', content: (model.userPrompt || '{source} to {target}. Only return the translation:\n\n{text}').replace(/{source}/g, sourceLangName).replace(/{target}/g, targetLangName).replace(/{text}/g, text) }
            ],
            temperature: 0.3
          };
        } else if (model.apiType === 'anthropic') {
          headers['x-api-key'] = key;
          headers['anthropic-version'] = '2023-06-01';
          endpoint = 'https://api.anthropic.com/v1/messages';
          body = {
            model: model.model,
            max_tokens: 1024,
            messages: [
              { role: 'user', content: `Translate from ${sourceLangName} to ${targetLangName}. Only return the translation:\n\n${text}` }
            ]
          };
        }
        
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: headers,
          body: JSON.stringify(body)
        });
        
        if (!response.ok) return { success: false, error: `API错误: ${response.status}` };
        const data = await response.json();
        
        if (model.apiType === 'openai' || model.apiType === '兼容OpenAI') {
          if (data.choices && data.choices[0]) {
            return { success: true, text: data.choices[0].message.content.trim() };
          }
        } else if (model.apiType === 'anthropic') {
          if (data.content && data.content[0]) {
            return { success: true, text: data.content[0].text.trim() };
          }
        }
        return { success: false, error: '翻译失败' };
      }

      return { success: false, error: '未知的翻译服务' };
    } catch (error) {
      console.error('Translation error:', error);
      return { success: false, error: error.message };
    }
  }

  async function doTranslate() {
    const text = inputText.value.trim();
    if (!text) {
      resultBox.textContent = '请输入要翻译的文本';
      return;
    }

    const translator = document.getElementById('translatorSelect')?.value || 'mymemory';

    loading.classList.add('show');
    resultBox.textContent = '';
    translateBtn.disabled = true;

    const result = await translate(text, translator, sourceLang.value, targetLang.value);

    loading.classList.remove('show');
    resultBox.textContent = result.success ? result.text : '翻译失败: ' + result.error;
    translateBtn.disabled = false;
  }

  function clearAll() {
    inputText.value = '';
    resultBox.textContent = '';
    inputText.focus();
  }

  translateBtn.addEventListener('click', doTranslate);
  clearBtn.addEventListener('click', clearAll);

  inputText.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' && e.ctrlKey) {
      doTranslate();
    }
  });

  sourceLang.addEventListener('change', function() {
    if (this.value === 'zh') targetLang.value = 'en';
    else if (this.value === 'en') targetLang.value = 'zh';
  });

  targetLang.addEventListener('change', function() {
    if (this.value === 'zh') sourceLang.value = 'en';
    else if (this.value === 'en') sourceLang.value = 'zh';
  });

  // ===== 全页翻译 =====
  const translatePageBtn = document.getElementById('translatePageBtn');
  const keepOriginalCheck = document.getElementById('keepOriginalCheck');

  translatePageBtn.addEventListener('click', async () => {
    const keepOriginal = keepOriginalCheck.checked;

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    chrome.tabs.sendMessage(tab.id, {
      action: 'translateFullPage',
      keepOriginal: keepOriginal
    }, (response) => {
      if (chrome.runtime.lastError) {
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => {
            if (window.translateFullPage) {
              window.translateFullPage(true);
            } else {
              alert('请刷新页面后重试，或重新安装插件');
            }
          }
        });
      }
    });

    window.close();
  });

  // ===== 设置 =====
  const translatorSelect = document.getElementById('translatorSelect');
  const defaultMode = document.getElementById('defaultMode');
  const enableSelection = document.getElementById('enableSelection');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');
  const saveSuccess = document.getElementById('saveSuccess');
  const apiKeySection = document.getElementById('apiKeySection');
  
  // API密钥输入元素
  const apiKeyInputs = {
    microsoft: document.getElementById('microsoftKey'),
    glm4: document.getElementById('glm4Key'),
    siliconflow: document.getElementById('siliconflowKey'),
    qwen: document.getElementById('qwenKey'),
    wenxin: document.getElementById('wenxinKey'),
    wenxin_secret: document.getElementById('wenxinSecret'),
    xunfei: document.getElementById('xunfeiKey'),
    gemini: document.getElementById('geminiKey'),
    openai: document.getElementById('openaiKey'),
    claude: document.getElementById('claudeKey')
  };

  // 需要API密钥的服务
  const servicesNeedKey = ['microsoft', 'glm4', 'siliconflow', 'qwen', 'wenxin', 'xunfei', 'gemini', 'openai', 'claude'];

  // 显示/隐藏API密钥输入
  function updateApiKeyVisibility() {
    const selectedService = translatorSelect.value;
    const needsKey = servicesNeedKey.includes(selectedService);
    
    apiKeySection.style.display = needsKey ? 'block' : 'none';
    
    // 隐藏所有密钥输入
    document.querySelectorAll('.api-key-item').forEach(el => {
      el.style.display = 'none';
    });
    
    // 显示当前服务的密钥输入
    if (needsKey) {
      const keyInputs = document.querySelectorAll(`.api-key-item[data-service="${selectedService}"]`);
      keyInputs.forEach(el => el.style.display = 'block');
    }
  }

  // 监听翻译服务切换
  translatorSelect.addEventListener('change', updateApiKeyVisibility);

  // ===== 自定义模型管理 =====
  const customModelList = document.getElementById('customModelList');
  const customModelModal = document.getElementById('customModelModal');
  const addCustomModelBtn = document.getElementById('addCustomModelBtn');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const cancelCustomModelBtn = document.getElementById('cancelCustomModelBtn');
  const saveCustomModelBtn = document.getElementById('saveCustomModelBtn');

  // 渲染自定义模型列表
  function renderCustomModels() {
    if (customModels.length === 0) {
      customModelList.innerHTML = `
        <div style="text-align: center; padding: 20px; color: #999; font-size: 13px;">
          暂无自定义模型<br>
          <span style="font-size: 11px;">点击上方「添加」配置您自己的API模型</span>
        </div>
      `;
      return;
    }

    customModelList.innerHTML = customModels.map(model => `
      <div class="custom-model-item">
        <div class="custom-model-info">
          <div class="custom-model-name">${model.name}</div>
          <div class="custom-model-endpoint">${model.endpoint} / ${model.model}</div>
        </div>
        <div class="custom-model-actions">
          <button class="use-btn" onclick="useCustomModel('${model.id}')">使用</button>
          <button class="delete-btn" onclick="deleteCustomModel('${model.id}')">删除</button>
        </div>
      </div>
    `).join('');
  }

  // 添加自定义模型
  addCustomModelBtn.addEventListener('click', () => {
    customModelModal.classList.add('show');
  });

  // 关闭弹窗
  function closeModal() {
    customModelModal.classList.remove('show');
    // 清空表单
    document.getElementById('customModelName').value = '';
    document.getElementById('customApiType').value = 'openai';
    document.getElementById('customEndpoint').value = 'https://api.openai.com/v1';
    document.getElementById('customModelName2').value = '';
    document.getElementById('customSystemPrompt').value = '你是一个专业的翻译助手，只返回翻译结果。';
    document.getElementById('customUserPrompt').value = '{source} to {target}. Only return the translation:\n\n{text}';
    document.getElementById('customApiKey').value = '';
  }

  closeModalBtn.addEventListener('click', closeModal);
  cancelCustomModelBtn.addEventListener('click', closeModal);
  
  customModelModal.addEventListener('click', (e) => {
    if (e.target === customModelModal) closeModal();
  });

  // 保存自定义模型
  saveCustomModelBtn.addEventListener('click', () => {
    const name = document.getElementById('customModelName').value.trim();
    const apiType = document.getElementById('customApiType').value;
    const endpoint = document.getElementById('customEndpoint').value.trim();
    const model = document.getElementById('customModelName2').value.trim();
    const systemPrompt = document.getElementById('customSystemPrompt').value.trim();
    const userPrompt = document.getElementById('customUserPrompt').value.trim();
    const apiKey = document.getElementById('customApiKey').value.trim();

    if (!name || !endpoint || !model || !apiKey) {
      alert('请填写完整信息');
      return;
    }

    const newModel = {
      id: Date.now().toString(),
      name: name,
      apiType: apiType,
      endpoint: endpoint,
      model: model,
      systemPrompt: systemPrompt,
      userPrompt: userPrompt
    };

    customModels.push(newModel);
    apiKeys[`custom_${newModel.id}`] = apiKey;

    // 添加到下拉选项
    const optgroup = translatorSelect.querySelector('optgroup[label="⚙️ 自定义模型"]');
    const option = document.createElement('option');
    option.value = `custom_${newModel.id}`;
    option.textContent = name;
    optgroup.appendChild(option);

    // 更新translators下拉
    translatorSelect.value = `custom_${newModel.id}`;

    renderCustomModels();
    closeModal();
    updateApiKeyVisibility();
    
    // 自动显示当前自定义模型的密钥输入
    apiKeySection.style.display = 'block';
  });

  // 使用自定义模型
  window.useCustomModel = function(id) {
    translatorSelect.value = `custom_${id}`;
    updateApiKeyVisibility();
    alert('已选择该自定义模型，请在下方输入API密钥后保存设置');
  };

  // 删除自定义模型
  window.deleteCustomModel = function(id) {
    if (!confirm('确定要删除该自定义模型吗？')) return;
    
    customModels = customModels.filter(m => m.id !== id);
    delete apiKeys[`custom_${id}`];
    
    // 从下拉选项中移除
    const option = translatorSelect.querySelector(`option[value="custom_${id}"]`);
    if (option) option.remove();
    
    renderCustomModels();
  };

  // 加载设置
  if (chrome && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get(['translator', 'keepOriginal', 'translationMode', 'enableSelection', 'apiKeys', 'customModels'], (result) => {
      if (result.translator) translatorSelect.value = result.translator;
      if (result.keepOriginal !== undefined) keepOriginalCheck.checked = result.keepOriginal;
      if (result.translationMode) defaultMode.value = result.translationMode;
      if (result.enableSelection !== undefined) enableSelection.checked = result.enableSelection;
      if (result.apiKeys) apiKeys = result.apiKeys;
      if (result.customModels) customModels = result.customModels;
      
      // 加载API密钥
      for (const [key, input] of Object.entries(apiKeyInputs)) {
        if (apiKeys[key] && input) {
          input.value = apiKeys[key];
        }
      }

      // 加载自定义模型到下拉
      if (customModels.length > 0) {
        const optgroup = translatorSelect.querySelector('optgroup[label="⚙️ 自定义模型"]');
        customModels.forEach(model => {
          const option = document.createElement('option');
          option.value = `custom_${model.id}`;
          option.textContent = model.name;
          optgroup.appendChild(option);
        });
      }
      
      renderCustomModels();
      updateApiKeyVisibility();
    });
  }

  // 保存设置
  saveSettingsBtn.addEventListener('click', () => {
    // 收集所有API密钥
    const allApiKeys = { ...apiKeys };
    for (const [key, input] of Object.entries(apiKeyInputs)) {
      if (input && input.value.trim()) {
        allApiKeys[key] = input.value.trim();
      }
    }

    const settings = {
      translator: translatorSelect.value,
      keepOriginal: keepOriginalCheck.checked,
      translationMode: defaultMode.value,
      enableSelection: enableSelection.checked,
      apiKeys: allApiKeys,
      customModels: customModels
    };

    chrome.storage.local.set(settings, () => {
      saveSuccess.classList.add('show');
      setTimeout(() => {
        saveSuccess.classList.remove('show');
      }, 3000);
    });
  });

  // 获取当前选中的文本
  chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
    chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      function: () => window.getSelection().toString().trim()
    }, (results) => {
      if (results && results[0] && results[0].result) {
        inputText.value = results[0].result;
        doTranslate();
      }
    });
  });

  inputText.focus();
});
