(function() {
  'use strict';

  if (window.translatorExtensionLoaded) return;
  window.translatorExtensionLoaded = true;

  let tooltip = null;
  let currentSelection = '';
  let enableSelection = false;
  let currentTranslator = 'mymemory';

  // 硬编码的 Babel Lite Token
  const BABEL_LITE_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoiak84TXd1TXNrd0tPWENjbWlqaThpZ01HQ2NuaWV2UGciLCJ1c2VyX3R5cGUiOiIxIiwibmJmIjoxNzc5MjY0MDQ1LCJleHAiOjE3NzkyNjU4NDUsImlhdCI6MTc3OTI2NDA0NSwiaXNzIjoiaW10LWFwaS1nbG9iYWwifQ.cK1CHkjmQflNos_AY9FfBKO73w5Dd1vJxEw-zmyUgH4';

  // 加载设置
  chrome.storage.local.get(['enableSelection', 'translator'], (result) => {
    if (result.enableSelection !== undefined) enableSelection = result.enableSelection;
    if (result.translator) currentTranslator = result.translator;
  });

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.enableSelection) enableSelection = changes.enableSelection.newValue;
    if (changes.translator) currentTranslator = changes.translator.newValue;
  });

  // ===== 翻译缓存 =====
  const translationCache = new Map();

  // 获取API密钥和自定义配置
  let apiKeys = {};
  let customModels = [];
  chrome.storage.local.get(['apiKeys', 'customModels'], (result) => {
    if (result.apiKeys) apiKeys = result.apiKeys;
    if (result.customModels) customModels = result.customModels;
  });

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

  // ===== 翻译服务列表 =====
  const translators = {
    mymemory: {
      name: 'MyMemory',
      nameCN: 'MyMemory',
      url: 'https://api.mymemory.translated.net/get',
      translate: async (text, fromLang, toLang) => {
        const langPair = `${fromLang}|${toLang}`;
        const url = `${translators.mymemory.url}?q=${encodeURIComponent(text)}&langpair=${langPair}`;
        const res = await fetch(url);
        const data = await res.json();
        if (data.responseStatus === 200) {
          return { success: true, text: data.responseData.translatedText };
        }
        return { success: false, error: data.responseDetails || 'Translation failed' };
      }
    },
    libretranslate: {
      name: 'LibreTranslate',
      nameCN: 'LibreTranslate',
      url: 'https://libretranslate.com/translate',
      translate: async (text, fromLang, toLang) => {
        // LibreTranslate 公开实例
        const instances = [
          'https://libretranslate.com/translate',
          'https://translate.argosopentech.com/translate',
          'https://translate.terraprint.co/translate'
        ];
        
        for (const baseUrl of instances) {
          try {
            const res = await fetch(baseUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                q: text,
                source: fromLang === 'auto' ? 'auto' : fromLang,
                target: toLang,
                format: 'text'
              })
            });
            
            if (res.ok) {
              const data = await res.json();
              return { success: true, text: data.translatedText };
            }
          } catch (e) {
            console.warn(`LibreTranslate instance ${baseUrl} failed:`, e);
            continue;
          }
        }
        return { success: false, error: 'All LibreTranslate instances failed' };
      }
    },
    google: {
      name: 'Google Translate',
      nameCN: '谷歌翻译',
      url: 'https://translate.googleapis.com/translate_a/single',
      translate: async (text, fromLang, toLang) => {
        try {
          const gl = fromLang === 'auto' ? 'auto' : fromLang;
          const sl = fromLang === 'auto' ? 'auto' : fromLang;
          const url = `${translators.google.url}?client=gtx&sl=${sl}&tl=${toLang}&dt=t&q=${encodeURIComponent(text)}`;
          
          const res = await fetch(url);
          const data = await res.json();
          
          if (data && data[0]) {
            const translated = data[0].map(item => item[0]).join('');
            return { success: true, text: translated };
          }
          return { success: false, error: 'Invalid response' };
        } catch (e) {
          return { success: false, error: e.message };
        }
      }
    },
    microsoft: {
      name: 'Microsoft Azure',
      nameCN: '微软翻译',
      requiresKey: true,
      translate: async (text, fromLang, toLang) => {
        const key = apiKeys.microsoft;
        if (!key) {
          return { success: false, error: '请先配置微软翻译API密钥' };
        }
        try {
          const url = 'https://api.cognitive.microsofttranslator.com/translate?api-version=3.0';
          const params = new URLSearchParams();
          params.append('to', toLang === 'zh' ? 'zh-Hans' : toLang);
          if (fromLang !== 'auto') {
            params.append('from', fromLang);
          }
          
          const res = await fetch(`${url}&${params.toString()}`, {
            method: 'POST',
            headers: {
              'Ocp-Apim-Subscription-Key': key,
              'Content-Type': 'application/json',
              'Ocp-Apim-Subscription-Region': 'global'
            },
            body: JSON.stringify([{ text }])
          });
          
          if (!res.ok) {
            const error = await res.text();
            return { success: false, error: `API错误: ${res.status} - ${error}` };
          }
          
          const data = await res.json();
          if (data && data[0] && data[0].translations && data[0].translations[0]) {
            return { success: true, text: data[0].translations[0].text };
          }
          return { success: false, error: 'Invalid response format' };
        } catch (e) {
          return { success: false, error: e.message };
        }
      }
    },
    glm4: {
      name: 'GLM-4 Flash',
      nameCN: 'GLM-4 Flash',
      requiresKey: true,
      translate: async (text, fromLang, toLang) => {
        const key = apiKeys.glm4;
        if (!key) {
          return { success: false, error: '请先配置GLM-4 API密钥' };
        }
        
        // 重试逻辑
        const maxRetries = 2;
        let lastError = null;
        
        for (let attempt = 0; attempt <= maxRetries; attempt++) {
          try {
            // 如果不是第一次尝试，等待一段时间再重试
            if (attempt > 0) {
              await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
            }
            
            const targetLang = toLang === 'zh' ? '中文' : (toLang === 'en' ? '英文' : toLang);
            const prompt = `请将以下文本翻译成${targetLang}，只返回翻译结果，不要添加任何解释：\n\n${text}`;
            
            const res = await fetch('https://open.bigmodel.cn/api/paas/v4/chat/completions', {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${key}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                model: 'glm-4-flash',
                messages: [
                  { role: 'system', content: '你是一个专业的翻译助手，只返回翻译结果，不做任何解释。' },
                  { role: 'user', content: prompt }
                ],
                temperature: 0.3
              })
            });
            
            if (!res.ok) {
              // 429 表示限流，可以重试
              if (res.status === 429 && attempt < maxRetries) {
                console.log(`GLM4 限流，第 ${attempt + 1} 次重试...`);
                lastError = `API限流: ${res.status}`;
                continue;
              }
              
              const error = await res.text();
              return { success: false, error: `API错误: ${res.status} - ${error}` };
            }
            
            const data = await res.json();
            if (data.choices && data.choices[0] && data.choices[0].message) {
              return { success: true, text: data.choices[0].message.content.trim() };
            }
            return { success: false, error: 'Invalid response format' };
          } catch (e) {
            lastError = e.message;
            console.error(`GLM4 翻译失败 (尝试 ${attempt + 1}/${maxRetries + 1}):`, e);
          }
        }
        
        return { success: false, error: `翻译失败: ${lastError || '未知错误'}` };
      }
    },
    babellite: {
      name: 'Babel Lite',
      nameCN: 'Babel Lite',
      requiresKey: false,
      translate: async (text, fromLang, toLang) => {
        try {
          const headers = {
            'Content-Type': 'application/json',
            'Accept': '*/*',
            'Accept-Language': 'zh-CN',
            'x-imt-product-line': 'verify',
            'Authorization': `Bearer ${BABEL_LITE_TOKEN}`
          };
          
          const res = await fetch('https://aigw1.immersivetranslate.com/v1/free/translate', {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({
              text: text,
              to: toLang === 'zh' ? 'zh-CN' : toLang
            })
          });
          
          if (!res.ok) {
            return translators._fallbackTranslate(text, fromLang, toLang);
          }
          
          const data = await res.json();
          if (data && data.result) {
            return { success: true, text: data.result };
          } else if (data && data.text) {
            return { success: true, text: data.text };
          } else if (data && data.translated_text) {
            return { success: true, text: data.translated_text };
          } else if (data && data.translation) {
            return { success: true, text: data.translation };
          }
          return { success: false, error: 'Invalid response' };
        } catch (e) {
          return translators._fallbackTranslate(text, fromLang, toLang);
        }
      }
    },
    siliconflow: {
      name: 'Silicon Flow',
      nameCN: '硅基流动',
      requiresKey: true,
      translate: async (text, fromLang, toLang) => {
        const key = apiKeys.siliconflow;
        if (!key) {
          return { success: false, error: '请先配置硅基流动API密钥' };
        }
        try {
          const targetLang = langNames[toLang] || toLang;
          const sourceHint = fromLang === 'auto' ? '' : `从${langNames[fromLang] || fromLang}翻译`;
          
          const res = await fetch('https://api.siliconflow.cn/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${key}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              model: 'deepseek-ai/DeepSeek-V2.5',
              messages: [
                { 
                  role: 'system', 
                  content: 'You are a professional translator. Translate the given text accurately. Return only the translation without explanations.' 
                },
                { 
                  role: 'user', 
                  content: `Translate the following text to ${targetLang}${sourceHint}. Only return the translation:\n\n${text}` 
                }
              ],
              temperature: 0.3,
              max_tokens: 2048
            })
          });
          
          if (!res.ok) {
            const error = await res.text();
            return { success: false, error: `API错误: ${res.status} - ${error}` };
          }
          
          const data = await res.json();
          if (data.choices && data.choices[0] && data.choices[0].message) {
            return { success: true, text: data.choices[0].message.content.trim() };
          }
          return { success: false, error: 'Invalid response format' };
        } catch (e) {
          return { success: false, error: e.message };
        }
      }
    },
    // ===== 通义千问 =====
    qwen: {
      name: 'Qwen (通义千问)',
      nameCN: '通义千问',
      requiresKey: true,
      translate: async (text, fromLang, toLang) => {
        const key = apiKeys.qwen;
        if (!key) return { success: false, error: '请先配置通义千问API密钥' };
        try {
          const targetLang = langNames[toLang] || toLang;
          const res = await fetch('https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${key}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              model: 'qwen-plus',
              messages: [
                { role: 'system', content: '你是一个专业的翻译助手，只返回翻译结果，不做任何解释。' },
                { role: 'user', content: `请将以下文本翻译成${targetLang}，只返回翻译结果：\n\n${text}` }
              ],
              temperature: 0.3
            })
          });
          if (!res.ok) return { success: false, error: `API错误: ${res.status}` };
          const data = await res.json();
          if (data.choices && data.choices[0]) {
            return { success: true, text: data.choices[0].message.content.trim() };
          }
          return { success: false, error: '翻译失败' };
        } catch (e) {
          return { success: false, error: e.message };
        }
      }
    },
    // ===== 讯飞星火 =====
    xunfei: {
      name: 'iFlytek Spark (讯飞星火)',
      nameCN: '讯飞星火',
      requiresKey: true,
      translate: async (text, fromLang, toLang) => {
        const key = apiKeys.xunfei;
        if (!key) return { success: false, error: '请先配置讯飞星火API密钥' };
        try {
          const targetLang = langNames[toLang] || toLang;
          const res = await fetch('https://spark-api.xf-yun.com/v3.5/chat', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              header: { app_id: key, uid: 'translator' },
              parameter: { chat: { domain: 'generalv3', temperature: 0.5 } },
              payload: {
                message: {
                  text: [
                    { role: 'system', content: '你是一个专业的翻译助手，只返回翻译结果。' },
                    { role: 'user', content: `请将以下文本翻译成${targetLang}，只返回翻译结果：\n\n${text}` }
                  ]
                }
              }
            })
          });
          if (!res.ok) return { success: false, error: `API错误: ${res.status}` };
          const data = await res.json();
          if (data.payload && data.payload.choices) {
            const result = data.payload.choices.text[0].content;
            return { success: true, text: result.trim() };
          }
          return { success: false, error: '翻译失败' };
        } catch (e) {
          return { success: false, error: e.message };
        }
      }
    },
    // ===== 百度文心一言 =====
    wenxin: {
      name: 'ERNIE Bot (文心一言)',
      nameCN: '文心一言',
      requiresKey: true,
      translate: async (text, fromLang, toLang) => {
        const key = apiKeys.wenxin;
        const secret = apiKeys.wenxin_secret;
        if (!key || !secret) return { success: false, error: '请先配置文心一言API密钥' };
        try {
          // 先获取access_token
          const tokenRes = await fetch(`https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${key}&client_secret=${secret}`);
          const tokenData = await tokenRes.json();
          if (!tokenData.access_token) return { success: false, error: '获取Token失败' };
          
          const targetLang = langNames[toLang] || toLang;
          const res = await fetch(`https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/completions?access_token=${tokenData.access_token}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: [
                { role: 'system', content: '你是一个专业的翻译助手，只返回翻译结果。' },
                { role: 'user', content: `请将以下文本翻译成${targetLang}，只返回翻译结果：\n\n${text}` }
              ]
            })
          });
          if (!res.ok) return { success: false, error: `API错误: ${res.status}` };
          const data = await res.json();
          if (data.result) {
            return { success: true, text: data.result.trim() };
          }
          return { success: false, error: '翻译失败' };
        } catch (e) {
          return { success: false, error: e.message };
        }
      }
    },
    // ===== Gemini =====
    gemini: {
      name: 'Google Gemini',
      nameCN: 'Gemini',
      requiresKey: true,
      translate: async (text, fromLang, toLang) => {
        const key = apiKeys.gemini;
        if (!key) return { success: false, error: '请先配置Gemini API密钥' };
        try {
          const targetLang = langNames[toLang] || toLang;
          const sourceLang = langNames[fromLang] || fromLang;
          const prompt = `Translate the following text from ${sourceLang} to ${targetLang}. Only return the translation, nothing else:\n\n${text}`;
          
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${key}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.3, maxOutputTokens: 2048 }
            })
          });
          if (!res.ok) return { success: false, error: `API错误: ${res.status}` };
          const data = await res.json();
          if (data.candidates && data.candidates[0] && data.candidates[0].content) {
            const result = data.candidates[0].content.parts[0].text;
            return { success: true, text: result.trim() };
          }
          return { success: false, error: '翻译失败' };
        } catch (e) {
          return { success: false, error: e.message };
        }
      }
    },
    // ===== OpenAI =====
    openai: {
      name: 'OpenAI (GPT)',
      nameCN: 'OpenAI GPT',
      requiresKey: true,
      translate: async (text, fromLang, toLang) => {
        const key = apiKeys.openai;
        const baseURL = apiKeys.openai_baseurl || 'https://api.openai.com/v1';
        if (!key) return { success: false, error: '请先配置OpenAI API密钥' };
        try {
          const targetLang = langNames[toLang] || toLang;
          const sourceLang = langNames[fromLang] || fromLang;
          const res = await fetch(`${baseURL}/chat/completions`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${key}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              model: 'gpt-3.5-turbo',
              messages: [
                { role: 'system', content: 'You are a professional translator. Return only the translation.' },
                { role: 'user', content: `Translate from ${sourceLang} to ${targetLang}. Only return the translation:\n\n${text}` }
              ],
              temperature: 0.3
            })
          });
          if (!res.ok) return { success: false, error: `API错误: ${res.status}` };
          const data = await res.json();
          if (data.choices && data.choices[0]) {
            return { success: true, text: data.choices[0].message.content.trim() };
          }
          return { success: false, error: '翻译失败' };
        } catch (e) {
          return { success: false, error: e.message };
        }
      }
    },
    // ===== Claude =====
    claude: {
      name: 'Anthropic Claude',
      nameCN: 'Claude',
      requiresKey: true,
      translate: async (text, fromLang, toLang) => {
        const key = apiKeys.claude;
        if (!key) return { success: false, error: '请先配置Claude API密钥' };
        try {
          const targetLang = langNames[toLang] || toLang;
          const sourceLang = langNames[fromLang] || fromLang;
          const res = await fetch('https://api.anthropic.com/v1/messages', {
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
                { role: 'user', content: `Translate from ${sourceLang} to ${targetLang}. Only return the translation, no explanation:\n\n${text}` }
              ]
            })
          });
          if (!res.ok) return { success: false, error: `API错误: ${res.status}` };
          const data = await res.json();
          if (data.content && data.content[0]) {
            return { success: true, text: data.content[0].text.trim() };
          }
          return { success: false, error: '翻译失败' };
        } catch (e) {
          return { success: false, error: e.message };
        }
      }
    },
    // ===== 自定义模型（动态从customModels配置读取）=====
    // 自定义模型通过 customModels 数组动态配置
    _fallbackTranslate: async (text, fromLang, toLang) => {
      try {
        const sl = fromLang === 'auto' ? 'auto' : fromLang;
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${toLang}&dt=t&q=${encodeURIComponent(text)}`;
        const res = await fetch(url);
        const data = await res.json();
        if (data && data[0]) {
          const translated = data[0].map(item => item[0]).join('');
          return { success: true, text: translated };
        }
        return { success: false, error: 'Fallback failed' };
      } catch (e) {
        return { success: false, error: e.message };
      }
    }
  };

  // ===== 动态自定义模型翻译器 =====
  function createCustomTranslator(config) {
    return {
      name: config.name,
      nameCN: config.name,
      requiresKey: true,
      translate: async (text, fromLang, toLang) => {
        const apiKey = apiKeys[`custom_${config.id}`];
        if (!apiKey) return { success: false, error: `请先配置 ${config.name} 的API密钥` };
        try {
          const targetLang = langNames[toLang] || toLang;
          const sourceLang = langNames[fromLang] || fromLang;
          
          const headers = { 'Content-Type': 'application/json' };
          if (config.apiType === 'openai') {
            headers['Authorization'] = `Bearer ${apiKey}`;
          } else if (config.apiType === 'anthropic') {
            headers['x-api-key'] = apiKey;
            headers['anthropic-version'] = '2023-06-01';
          }
          
          let body, endpoint, model;
          
          if (config.apiType === 'openai' || config.apiType === '兼容OpenAI') {
            endpoint = `${config.endpoint}/chat/completions`;
            model = config.model || 'gpt-3.5-turbo';
            body = {
              model: model,
              messages: [
                { role: 'system', content: config.systemPrompt || 'You are a professional translator. Return only the translation.' },
                { role: 'user', content: (config.userPrompt || 'Translate from {source} to {target}. Only return the translation:\n\n{text}').replace('{source}', sourceLang).replace('{target}', targetLang).replace('{text}', text) }
              ],
              temperature: 0.3
            };
          } else if (config.apiType === 'anthropic') {
            endpoint = 'https://api.anthropic.com/v1/messages';
            model = config.model || 'claude-3-haiku-20240307';
            body = {
              model: model,
              max_tokens: 1024,
              messages: [
                { role: 'user', content: `Translate from ${sourceLang} to ${targetLang}. Only return the translation:\n\n${text}` }
              ]
            };
          }
          
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(body)
          });
          
          if (!res.ok) {
            const error = await res.text();
            return { success: false, error: `API错误: ${res.status} - ${error}` };
          }
          
          const data = await res.json();
          
          if (config.apiType === 'openai' || config.apiType === '兼容OpenAI') {
            if (data.choices && data.choices[0]) {
              return { success: true, text: data.choices[0].message.content.trim() };
            }
          } else if (config.apiType === 'anthropic') {
            if (data.content && data.content[0]) {
              return { success: true, text: data.content[0].text.trim() };
            }
          }
          
          return { success: false, error: '翻译失败' };
        } catch (e) {
          return { success: false, error: e.message };
        }
      }
    };
  }

  // 动态加载自定义模型到translators
  function loadCustomModels() {
    chrome.storage.local.get(['customModels', 'apiKeys'], (result) => {
      if (result.customModels) {
        customModels = result.customModels;
        for (const model of customModels) {
          if (model.enabled !== false) {
            translators[`custom_${model.id}`] = createCustomTranslator(model);
          }
        }
      }
      if (result.apiKeys) {
        apiKeys = result.apiKeys;
      }
    });
  }
  
  // 初始化时加载自定义模型
  loadCustomModels();

  // ===== 翻译函数 =====
  async function translate(text, fromLang = 'en', toLang = 'zh') {
    // 检查缓存
    const cacheKey = `${currentTranslator}:${fromLang}:${toLang}:${text}`;
    if (translationCache.has(cacheKey)) {
      return translationCache.get(cacheKey);
    }

    const translator = translators[currentTranslator];
    if (!translator) {
      return { success: false, error: 'Unknown translator' };
    }

    const result = await translator.translate(text, fromLang, toLang);
    
    if (result.success) {
      translationCache.set(cacheKey, result);
    }
    
    return result;
  }

  // ===== 并发控制 =====
  function asyncPool(concurrency, items, fn) {
    const results = [];
    let index = 0;
    let running = 0;
    const isGlm4 = currentTranslator === 'glm4';
    
    return new Promise((resolve) => {
      function next() {
        while (running < concurrency && index < items.length) {
          const currentIndex = index++;
          running++;
          
          const executeFn = async () => {
            // 对于智谱 GLM，在每次请求前添加延迟
            if (isGlm4 && currentIndex > 0) {
              await new Promise(resolve => setTimeout(resolve, 200));
            }
            return fn(items[currentIndex], currentIndex);
          };
          
          executeFn().then((result) => {
            results[currentIndex] = result;
            running--;
            next();
          }).catch(() => {
            results[currentIndex] = null;
            running--;
            next();
          });
        }
        if (running === 0 && index >= items.length) {
          resolve(results);
        }
      }
      next();
    });
  }

  // ===== 批量翻译 =====
  async function batchTranslate(texts, concurrency = 8) {
    // 去重 + 缓存检查
    const uniqueItems = [];
    for (const text of [...new Set(texts)]) {
      const key = `${currentTranslator}:en:zh:${text}`;
      if (translationCache.has(key)) {
        uniqueItems.push({ text, cached: true, cacheKey: key });
      } else {
        uniqueItems.push({ text, cached: false });
      }
    }

    // 需要翻译的
    const needTranslate = uniqueItems.filter(item => !item.cached);

    if (needTranslate.length > 0) {
      // 并发翻译
      const results = await asyncPool(concurrency, needTranslate, async (item) => {
        const result = await translate(item.text, 'en', 'zh');
        return { text: item.text, ...result };
      });

      // 写入缓存
      for (const r of results) {
        if (r && r.success) {
          const key = `${currentTranslator}:en:zh:${r.text}`;
          translationCache.set(key, r.text);
        }
      }
    }

    // 返回所有翻译结果
    return texts.map(text => {
      const key = `${currentTranslator}:en:zh:${text}`;
      return translationCache.get(key) || text;
    });
  }

  // ===== 选词翻译 =====
  function createTooltip() {
    if (tooltip) return tooltip;
    tooltip = document.createElement('div');
    tooltip.id = 'translator-tooltip';
    tooltip.className = 'translator-tooltip';
    tooltip.innerHTML = `
      <div class="translator-header">
        <span class="translator-title">🌐 翻译</span>
        <button class="translator-close">&times;</button>
      </div>
      <div class="translator-content">
        <div class="translator-source"></div>
        <div class="translator-divider"></div>
        <div class="translator-result"></div>
      </div>
      <div class="translator-loading">翻译中...</div>
    `;
    document.body.appendChild(tooltip);
    tooltip.querySelector('.translator-close').addEventListener('click', hideTooltip);
    document.addEventListener('click', function(e) {
      if (tooltip && !tooltip.contains(e.target)) hideTooltip();
    });
    return tooltip;
  }

  function hideTooltip() {
    if (tooltip) tooltip.classList.remove('show');
  }

  function showTooltip(x, y) {
    const el = createTooltip();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    let left = x + 10;
    let top = y + 10;
    if (left + 320 > viewportWidth) left = x - 330;
    if (top + 200 > viewportHeight) top = y - 210;
    el.style.left = Math.max(10, left) + 'px';
    el.style.top = Math.max(10, top) + 'px';
    el.classList.add('show');
  }

  async function handleSelection(e) {
    if (!enableSelection) return;
    const selection = window.getSelection();
    const text = selection.toString().trim();
    if (!text || text.length < 2 || text.length > 500 || /^\d+$/.test(text)) {
      hideTooltip();
      return;
    }
    currentSelection = text;
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    showTooltip(rect.left + window.scrollX, rect.bottom + window.scrollY);
    
    if (tooltip) {
      tooltip.querySelector('.translator-loading').style.display = 'block';
      tooltip.querySelector('.translator-source').textContent = '';
      tooltip.querySelector('.translator-result').textContent = '';
    }

    const result = await translate(text, 'en', 'zh');
    
    if (tooltip) {
      tooltip.querySelector('.translator-loading').style.display = 'none';
      tooltip.querySelector('.translator-source').textContent = result.text || text;
      const resultEl = tooltip.querySelector('.translator-result');
      if (result.success) {
        resultEl.textContent = result.text;
        resultEl.classList.remove('error');
      } else {
        resultEl.textContent = '翻译失败: ' + result.error;
        resultEl.classList.add('error');
      }
    }
  }

  let selectionTimeout;
  document.addEventListener('mouseup', function(e) {
    if (e.target.closest('#translator-tooltip')) return;
    clearTimeout(selectionTimeout);
    selectionTimeout = setTimeout(() => handleSelection(e), 200);
  });

  document.addEventListener('keydown', function(e) {
    if (e.key === 't' && e.ctrlKey) {
      e.preventDefault();
      const selection = window.getSelection();
      const text = selection.toString().trim();
      if (text) {
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        showTooltip(rect.left + window.scrollX, rect.bottom + window.scrollY);
        translate(text, 'en', 'zh').then(result => {
          if (tooltip) {
            tooltip.querySelector('.translator-loading').style.display = 'none';
            tooltip.querySelector('.translator-source').textContent = text;
            const resultEl = tooltip.querySelector('.translator-result');
            resultEl.textContent = result.success ? result.text : '失败: ' + result.error;
            resultEl.classList.toggle('error', !result.success);
          }
        });
      }
    }
  });

  // ===== 全页翻译 =====
  window.translateFullPage = async function(keepOriginal = true) {
    if (window.fullPageTranslating) {
      alert('页面正在翻译中，请稍候...');
      return;
    }
    if (document.querySelector('.translator-page-translated')) {
      if (confirm('页面已经翻译过了。要重新翻译吗？')) location.reload();
      return;
    }

    window.fullPageTranslating = true;

    // 进度提示
    const progress = document.createElement('div');
    progress.id = 'translator-page-progress';
    progress.innerHTML = `
      <div style="
        position: fixed; top: 20px; right: 20px;
        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
        color: white; padding: 16px 24px; border-radius: 12px;
        box-shadow: 0 8px 32px rgba(0,0,0,0.2); z-index: 999999;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        max-width: 300px;
      ">
        <div style="font-weight: 600; margin-bottom: 8px;">🌐 正在翻译页面...</div>
        <div id="translator-progress-text" style="font-size: 13px; opacity: 0.9;">正在分析页面内容...</div>
        <div style="margin-top: 12px; height: 4px; background: rgba(255,255,255,0.3); border-radius: 2px;">
          <div id="translator-progress-bar" style="height: 100%; width: 0%; background: white; border-radius: 2px; transition: width 0.3s;"></div>
        </div>
      </div>
    `;
    document.body.appendChild(progress);

    const progressText = document.getElementById('translator-progress-text');
    const progressBar = document.getElementById('translator-progress-bar');

    function isSentence(text) {
      if (!text) return false;
      text = text.trim();
      
      if (text.length < 5) return false;
      if (!/\s/.test(text)) return false;
      if (!/[a-zA-Z]/.test(text)) return false;
      if (/^[\d\s\W]+$/.test(text)) return false;
      
      // 过滤 JSON、脚本、代码等
      if (text.includes('{') && text.includes('}') && text.includes('"')) return false;
      if (text.includes('json') || text.includes('props') || text.includes('resolvedServer')) return false;
      if (/^\s*\[.*\]\s*$/.test(text)) return false; // 数组格式
      if (/function\s*\(/.test(text)) return false; // 函数定义
      if (text.includes('http') && text.includes('http').length > 1) return false; // 单行URL
      if (text.includes('props') && text.includes('resolved')) return false; // React/框架内容
      
      return true;
    }

    // 收集需要翻译的块级元素
    // 关键：翻译文章/说明区域，包括列表
    const blockTags = ['P', 'BLOCKQUOTE', 'FIGCAPTION', 'CAPTION', 'LI'];
    const allElements = document.querySelectorAll(blockTags.join(','));
    const translateUnits = [];
    const seenTexts = new Set();

    // 获取元素完整文本，不排除任何内容
    function getTextExcludeLinks(el) {
      return el.textContent.trim();
    }

    for (const el of allElements) {
      if (el.classList.contains('translator-page-translated') || el.classList.contains('translator-translation')) continue;
      
      // 跳过脚本、数据元素
      if (el.querySelector('script, noscript') !== null) continue;
      
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
      
      // 容器过滤 - 不过滤列表
      const skipContainers = 'nav, header, footer, aside, menu, section, address, time, form, table, thead, tbody, tfoot, tr, th, td, script, style, noscript, iframe, object, embed, svg, canvas, video, audio, img, picture, source, track, map, area, link, meta, base, br, hr';
      if (el.closest(skipContainers)) continue;
      
      const parentTag = el.parentElement?.tagName.toLowerCase();
      if (parentTag && ['button', 'a', 'nav', 'header', 'footer', 'aside', 'form', 'select', 'option'].includes(parentTag)) continue;

      const text = getTextExcludeLinks(el);
      if (!text || text.length < 5) continue;
      if (seenTexts.has(text)) continue;
      if (!isSentence(text)) continue;

      seenTexts.add(text);
      translateUnits.push({
        element: el,
        text: text,
        translated: false
      });
    }

    const total = translateUnits.length;
    if (total === 0) {
      progress.remove();
      window.fullPageTranslating = false;
      alert('页面中没有需要翻译的英文句子');
      return;
    }

    progressText.textContent = `找到 ${total} 个段落，使用 ${translators[currentTranslator].nameCN || currentTranslator} 翻译中...`;

    // 检查元素是否在视口内
    function isInViewport(element) {
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight;
      const vw = window.innerWidth || document.documentElement.clientWidth;
      return rect.top < vh && rect.bottom > 0 && rect.left < vw && rect.right > 0;
    }

    // 并发翻译，完成一个立即显示一个
    let completedCount = 0;

    async function translateAndShow(unit) {
      if (unit.translated) return;
      try {
        // 检查元素是否还在 DOM 中
        if (!document.body.contains(unit.element)) {
          unit.translated = true;
          completedCount++;
          updateProgress();
          return;
        }

        const result = await translate(unit.text, 'en', 'zh');
        if (!result.success || !result.text || result.text.trim() === '') {
          console.warn(`翻译失败: ${unit.text.substring(0, 50)}... 原因: ${result.error || '无结果'}`);
          unit.translated = true;
          completedCount++;
          updateProgress();
          return;
        }

        // 不修改原文元素，在原文后面插入翻译 - 模仿沉浸式翻译效果
        const translationEl = document.createElement('div');
        translationEl.className = 'translator-page-translated translator-translation';
        translationEl.style.cssText = 'display:block;margin:2px 0;padding:2px 0;color:#1a73e8;font-size:0.98em;line-height:1.6;';
        translationEl.textContent = result.text;

        unit.element.insertAdjacentElement('afterend', translationEl);

        unit.translated = true;
        completedCount++;
        updateProgress();
      } catch (err) {
        unit.translated = true;
        completedCount++;
        updateProgress();
      }
    }

    function updateProgress() {
      const pct = (completedCount / total * 100).toFixed(0);
      progressBar.style.width = pct + '%';
      progressText.textContent = `已翻译 ${completedCount}/${total} 段...`;
    }

    // 分两批：视口内优先，然后视口外
    const viewportUnits = [];
    const offscreenUnits = [];
    for (const unit of translateUnits) {
      if (isInViewport(unit.element)) {
        viewportUnits.push(unit);
      } else {
        offscreenUnits.push(unit);
      }
    }

    // 并发翻译视口内的段落（并发数5）
    const concurrency = currentTranslator === 'glm4' ? 2 : 5;

    async function concurrentTranslate(units) {
      let running = 0;
      let idx = 0;

      return new Promise((resolve) => {
        function next() {
          while (running < concurrency && idx < units.length) {
            const unit = units[idx++];
            if (unit.translated) {
              completedCount++;
              updateProgress();
              continue;
            }
            running++;
            translateAndShow(unit).then(() => {
              running--;
              next();
            }).catch(() => {
              running--;
              next();
            });
          }
          if (running === 0 && idx >= units.length) {
            resolve();
          }
        }
        next();
      });
    }

    // 先翻译视口内
    if (viewportUnits.length > 0) {
      progressText.textContent = `翻译首屏 ${viewportUnits.length} 段...`;
      await concurrentTranslate(viewportUnits);
    }

    // 再翻译视口外
    if (offscreenUnits.length > 0) {
      progressText.textContent = `翻译剩余 ${offscreenUnits.length} 段...`;
      await concurrentTranslate(offscreenUnits);
    }

    // 翻译完成
    progressBar.style.width = '100%';
    if (completedCount === 0) {
      progressText.textContent = '翻译失败，请尝试切换翻译服务';
      setTimeout(() => {
        progress.remove();
        window.fullPageTranslating = false;
      }, 3000);
    } else {
      progressText.textContent = `完成！翻译 ${completedCount}/${total} 段`;
      setTimeout(() => {
        progress.remove();
        window.fullPageTranslating = false;
        showRestoreButton();
      }, 2000);
    }
  };

  // 显示恢复按钮
  function showRestoreButton() {
    const restoreBtn = document.createElement('button');
    restoreBtn.id = 'translator-restore-btn';
    restoreBtn.innerHTML = '🔄 恢复原文';
    restoreBtn.style.cssText = `
      position:fixed;bottom:20px;right:20px;
      background:linear-gradient(135deg,#667eea 0%,#764ba2 100%);
      color:white;border:none;padding:12px 20px;border-radius:8px;
      cursor:pointer;font-size:14px;font-weight:500;
      box-shadow:0 4px 12px rgba(0,0,0,0.15);z-index:999999;
    `;
    restoreBtn.onclick = () => location.reload();
    document.body.appendChild(restoreBtn);
  }

  // HTML转义
  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // 获取当前翻译器名称
  window.getCurrentTranslator = function() {
    return currentTranslator;
  };

  window.getAvailableTranslators = function() {
    return Object.keys(translators).map(key => ({
      id: key,
      name: translators[key].name,
      nameCN: translators[key].nameCN || translators[key].name
    }));
  };

  // 监听消息
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'translateFullPage') {
      window.translateFullPage(request.keepOriginal);
      sendResponse({ success: true });
    }
    if (request.action === 'getTranslator') {
      sendResponse({ translator: currentTranslator });
    }
    return true;
  });

  console.log('🌐 简易翻译助手已加载（多翻译服务版）');
})();
