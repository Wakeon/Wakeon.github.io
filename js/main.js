/* ==========================================================================
   W-LAB Portfolio — Core Interactive Script
   Handles: Bilingual FR/EN switching, Mobile Drawer, Project Filters, FAQ, Form
   ========================================================================== */

(function () {
  const STORAGE_KEY = 'wlab_portfolio_lang';
  const DEFAULT_LANG = 'fr';

  function getSavedLang() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved === 'en' || saved === 'fr' ? saved : DEFAULT_LANG;
    } catch (e) {
      return DEFAULT_LANG;
    }
  }

  function applyTranslations(lang) {
    const dict = (window.WLAB_TRANSLATIONS && window.WLAB_TRANSLATIONS[lang]) || {};
    document.documentElement.lang = lang;

    // Update page <title> if mapped
    const titleEl = document.querySelector('title[data-i18n-title]');
    if (titleEl) {
      const titleKey = titleEl.getAttribute('data-i18n-title');
      if (dict[titleKey]) {
        document.title = dict[titleKey];
      }
    }

    // Plain text nodes
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (dict[key] !== undefined) {
        el.textContent = dict[key];
      }
    });

    // Rich HTML nodes (only controlled span highlights)
    document.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const key = el.getAttribute('data-i18n-html');
      if (dict[key] !== undefined) {
        el.innerHTML = dict[key];
      }
    });

    // Input placeholders
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (dict[key] !== undefined) {
        el.setAttribute('placeholder', dict[key]);
      }
    });

    // Update toggle buttons active state
    document.querySelectorAll('.lang-btn[data-lang]').forEach((btn) => {
      const isActive = btn.getAttribute('data-lang') === lang;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });

    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (e) {
      // Ignore storage restriction errors
    }
  }

  function initLanguageSwitcher() {
    const currentLang = getSavedLang();
    applyTranslations(currentLang);

    document.querySelectorAll('.lang-btn[data-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetLang = btn.getAttribute('data-lang');
        if (targetLang === 'fr' || targetLang === 'en') {
          applyTranslations(targetLang);
        }
      });
    });
  }

  function initMobileMenu() {
    const toggle = document.getElementById('mobileMenuToggle');
    const drawer = document.getElementById('mobileNavDrawer');
    if (!toggle || !drawer) return;

    toggle.addEventListener('click', () => {
      const isOpen = drawer.classList.toggle('open');
      toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    drawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        drawer.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  function initDropdowns() {
    const dropdowns = document.querySelectorAll('.nav-dropdown');
    dropdowns.forEach((dd) => {
      const btn = dd.querySelector('.nav-dropdown-btn');
      if (!btn) return;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = dd.classList.toggle('open');
        btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      });
    });

    document.addEventListener('click', () => {
      dropdowns.forEach((dd) => {
        dd.classList.remove('open');
        const btn = dd.querySelector('.nav-dropdown-btn');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  function initProjectFilters() {
    const buttons = document.querySelectorAll('.filter-btn[data-filter]');
    if (!buttons.length) return;

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const filter = btn.getAttribute('data-filter');
        buttons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');

        document.querySelectorAll('.project-card[data-category]').forEach((card) => {
          const categories = (card.getAttribute('data-category') || '').split(/\s+/);
          const match = filter === 'all' || categories.includes(filter);
          card.classList.toggle('hidden', !match);
        });
      });
    });
  }

  function initProjectGallery() {
    const form = document.getElementById('galleryUploadForm');
    const gallery = document.getElementById('userGallery');
    const feedback = document.getElementById('galleryFeedback');
    if (!form || !gallery || !feedback) return;

    if (window.WLAB_BACKEND_CONFIGURED) {
      form.closest('.gallery-manager').hidden = true;
      (async () => {
        try {
          const client = await window.WLAB_BACKEND_READY;
          if (!client) throw new Error('Supabase is configured but its client could not be loaded.');
          const { data, error } = await client
            .from('gallery_images')
            .select('title,alt_text,category,storage_path')
            .eq('is_published', true)
            .order('sort_order')
            .order('created_at', { ascending: false });
          if (error) throw error;

          gallery.replaceChildren();
          data.forEach((item) => {
            const card = document.createElement('article');
            card.className = 'project-card';
            card.dataset.category = item.category;
            const media = document.createElement('div');
            media.className = 'photo-frame__media ratio-4x3';
            const image = document.createElement('img');
            image.alt = item.alt_text;
            image.loading = 'lazy';
            image.src = client.storage.from('portfolio-gallery').getPublicUrl(item.storage_path).data.publicUrl;
            const badge = document.createElement('span');
            badge.className = 'photo-frame__badge';
            const categoryKey = {
              infographie: 'proj.f.info',
              programmation: 'proj.f.prog',
              securite: 'proj.f.sec',
              entrepreneuriat: 'proj.f.ent',
              it: 'proj.f.it'
            }[item.category];
            const categoryColor = {
              infographie: 'orange',
              programmation: 'blue',
              securite: 'green',
              entrepreneuriat: 'orange',
              it: 'blue'
            }[item.category];
            badge.className = `photo-frame__badge photo-frame__badge--${categoryColor}`;
            const lang = getSavedLang();
            badge.textContent = window.WLAB_TRANSLATIONS[lang][categoryKey] || item.category;
            const body = document.createElement('div');
            body.className = 'project-card__body';
            const title = document.createElement('h2');
            title.className = 'project-card__title';
            title.textContent = item.title;
            media.append(image, badge);
            body.appendChild(title);
            card.append(media, body);
            gallery.appendChild(card);
          });
        } catch (error) {
          feedback.textContent = getSavedLang() === 'en'
            ? 'The published gallery could not be loaded.'
            : 'Impossible de charger la galerie publiée.';
          console.error('Unable to load the published project gallery.', error);
        }
      })();
      return;
    }

    const STORAGE_KEY = 'wlab_gallery_demo_items';
    const imageInput = document.getElementById('galleryImage');
    const titleInput = document.getElementById('galleryTitle');
    const categoryInput = document.getElementById('galleryCategory');

    const translate = (key) => {
      const lang = getSavedLang();
      const dictionary = window.WLAB_TRANSLATIONS && window.WLAB_TRANSLATIONS[lang];
      return (dictionary && dictionary[key]) || key;
    };

    const readItems = () => {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    };

    const renderItems = () => {
      gallery.replaceChildren();
      const items = readItems();
      items.forEach((item) => {
        const card = document.createElement('article');
        card.className = 'project-card user-gallery-card';
        card.dataset.category = item.category;
        const media = document.createElement('div');
        media.className = 'photo-frame__media ratio-4x3';
        const image = document.createElement('img');
        image.src = item.image;
        image.alt = item.title;
        const body = document.createElement('div');
        body.className = 'project-card__body';
        const title = document.createElement('h3');
        title.className = 'project-card__title';
        title.textContent = item.title;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn btn--outline btn--sm';
        remove.dataset.removeGalleryItem = item.id;
        remove.textContent = translate('gallery.remove');
        media.appendChild(image);
        body.append(title, remove);
        card.append(media, body);
        gallery.appendChild(card);
      });

      const activeFilter = document.querySelector('.filter-btn.active');
      if (activeFilter) {
        const filter = activeFilter.getAttribute('data-filter');
        gallery.querySelectorAll('.project-card').forEach((card) => {
          card.classList.toggle('hidden', filter !== 'all' && card.dataset.category !== filter);
        });
      }
    };

    try {
      renderItems();
    } catch (error) {
      feedback.textContent = translate('gallery.storageError');
      console.error('Unable to load the local portfolio gallery.', error);
    }

    gallery.addEventListener('click', (event) => {
      const button = event.target.closest('[data-remove-gallery-item]');
      if (!button) return;

      try {
        const items = readItems().filter((item) => item.id !== button.dataset.removeGalleryItem);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
        renderItems();
        feedback.textContent = translate('gallery.removed');
      } catch (error) {
        feedback.textContent = translate('gallery.storageError');
        console.error('Unable to remove a local gallery item.', error);
      }
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;

      const file = imageInput.files && imageInput.files[0];
      if (!file || !file.type.startsWith('image/')) {
        feedback.textContent = translate('gallery.invalidImage');
        return;
      }
      if (file.size > 900 * 1024) {
        feedback.textContent = translate('gallery.imageTooLarge');
        return;
      }

      const reader = new FileReader();
      reader.addEventListener('load', () => {
        try {
          const items = readItems();
          items.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            title: titleInput.value.trim(),
            category: categoryInput.value,
            image: reader.result
          });
          localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
          renderItems();
          form.reset();
          feedback.textContent = translate('gallery.added');
        } catch (error) {
          feedback.textContent = translate('gallery.storageError');
          console.error('Unable to save an image in the local portfolio gallery.', error);
        }
      });
      reader.addEventListener('error', () => {
        feedback.textContent = translate('gallery.readError');
      });
      reader.readAsDataURL(file);
    });
  }

  function initReceiptPreview() {
    const input = document.getElementById('receiptFile');
    const preview = document.getElementById('receiptImagePreview');
    const feedback = document.getElementById('receiptFeedback');
    const printButton = document.getElementById('printReceiptButton');
    if (!input || !preview || !feedback || !printButton) return;

    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        feedback.textContent = getSavedLang() === 'en' ? 'Choose an image file.' : 'Choisissez un fichier image.';
        input.value = '';
        return;
      }

      preview.src = URL.createObjectURL(file);
      preview.hidden = false;
      feedback.textContent = getSavedLang() === 'en'
        ? 'Receipt preview is only available in this browser.'
        : 'L’aperçu du reçu est uniquement disponible dans ce navigateur.';
      printButton.disabled = false;
    });

    printButton.addEventListener('click', () => {
      if (!preview.src || preview.hidden) return;
      document.body.classList.add('print-receipt');
      window.print();
    });

    window.addEventListener('afterprint', () => document.body.classList.remove('print-receipt'));
  }

  function initFaqAccordion() {
    const items = document.querySelectorAll('.faq-item');
    items.forEach((item) => {
      const btn = item.querySelector('.faq-btn');
      if (!btn) return;
      btn.addEventListener('click', () => {
        const wasOpen = item.classList.contains('open');
        items.forEach((other) => other.classList.remove('open'));
        if (!wasOpen) {
          item.classList.add('open');
        }
      });
    });
  }

  function initContactAssistant() {
    const form = document.getElementById('chatForm');
    const input = document.getElementById('chatInput');
    const messages = document.getElementById('chatMessages');
    const feedback = document.getElementById('chatFeedback');
    const recordButton = document.getElementById('recordAudioButton');
    const audioPreview = document.getElementById('audioPreview');
    if (!form || !input || !messages || !feedback || !recordButton || !audioPreview) return;

    const translate = (key) => {
      const lang = getSavedLang();
      const dictionary = window.WLAB_TRANSLATIONS && window.WLAB_TRANSLATIONS[lang];
      return (dictionary && dictionary[key]) || key;
    };

    let client;
    let currentUser;
    let conversationId;
    let messageChannel;
    let captchaWidget;
    let captchaToken;
    let captchaWaiter;

    const renderMessage = async (item, role) => {
      const message = document.createElement('div');
      message.className = `chat-message chat-message--${role}`;
      const author = document.createElement('span');
      author.className = 'chat-message__author';
      author.textContent = translate(role === 'user' ? 'cont.chat.user' : 'cont.chat.assistant');
      message.appendChild(author);
      if (item.content) {
        const content = document.createElement('p');
        content.textContent = item.content;
        message.appendChild(content);
      }
      if (item.media_path && client) {
        const { data, error } = await client.storage
          .from('chat-attachments')
          .createSignedUrl(item.media_path, 3600);
        if (error) throw error;
        const player = document.createElement('audio');
        player.controls = true;
        player.src = data.signedUrl;
        message.appendChild(player);
      }
      messages.appendChild(message);
      messages.scrollTop = messages.scrollHeight;
    };

    const loadMessages = async () => {
      if (!client || !conversationId || !currentUser) return;
      const { data, error } = await client
        .from('chat_messages')
        .select('id,sender_id,content,media_path,created_at')
        .eq('conversation_id', conversationId)
        .order('created_at');
      if (error) throw error;

      messages.replaceChildren();
      if (!data.length) {
        const welcome = document.createElement('div');
        welcome.className = 'chat-message chat-message--assistant';
        const author = document.createElement('span');
        author.className = 'chat-message__author';
        author.textContent = translate('cont.chat.assistant');
        const content = document.createElement('p');
        content.textContent = translate('cont.chat.welcome');
        welcome.append(author, content);
        messages.appendChild(welcome);
      } else {
        for (const item of data) {
          await renderMessage(item, item.sender_id === currentUser.id ? 'user' : 'assistant');
        }
      }
      messages.scrollTop = messages.scrollHeight;
    };

    const loadTurnstile = () => {
      if (window.turnstile) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const existing = document.querySelector('script[data-turnstile]');
        if (existing) {
          existing.addEventListener('load', resolve, { once: true });
          existing.addEventListener('error', () => reject(new Error('Verification service could not be loaded.')), { once: true });
          return;
        }
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.dataset.turnstile = 'true';
        script.onload = resolve;
        script.onerror = () => reject(new Error('Verification service could not be loaded.'));
        document.head.appendChild(script);
      });
    };

    const getCaptchaToken = async () => {
      const siteKey = window.WLAB_BACKEND_CONFIG && window.WLAB_BACKEND_CONFIG.turnstileSiteKey;
      if (!siteKey) throw new Error(translate('cont.chat.captchaMissing'));
      await loadTurnstile();
      if (captchaToken) return captchaToken;
      if (!captchaWidget) {
        captchaWidget = window.turnstile.render('#chatCaptcha', {
          sitekey: siteKey,
          callback: (token) => {
            captchaToken = token;
            if (captchaWaiter) {
              captchaWaiter.resolve(token);
              captchaWaiter = null;
            }
          },
          'expired-callback': () => { captchaToken = null; },
          'error-callback': () => {
            if (captchaWaiter) {
              captchaWaiter.reject(new Error(translate('cont.chat.captchaFailed')));
              captchaWaiter = null;
            }
          }
        });
      } else {
        window.turnstile.reset(captchaWidget);
      }

      captchaWaiter = {};
      return new Promise((resolve, reject) => {
        captchaWaiter.resolve = resolve;
        captchaWaiter.reject = reject;
        window.setTimeout(() => {
          if (captchaWaiter) {
            captchaWaiter.reject(new Error(translate('cont.chat.captchaFailed')));
            captchaWaiter = null;
          }
        }, 120000);
      });
    };

    const ensureConversation = async () => {
      if (!window.WLAB_BACKEND_CONFIGURED) return null;
      client = await window.WLAB_BACKEND_READY;
      if (!client) throw new Error(translate('cont.chat.backendUnavailable'));
      if (!currentUser) {
        const { data: sessionData, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        let session = sessionData.session;
        if (!session) {
          const token = await getCaptchaToken();
          const { data, error } = await client.auth.signInAnonymously({ options: { captchaToken: token } });
          captchaToken = null;
          if (captchaWidget) window.turnstile.reset(captchaWidget);
          if (error) throw error;
          session = data.session;
        }
        currentUser = session.user;
      }

      if (!conversationId) {
        const { data: existing, error: selectError } = await client
          .from('chat_conversations')
          .select('id')
          .eq('owner_id', currentUser.id)
          .order('last_message_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (selectError) throw selectError;
        if (existing) {
          conversationId = existing.id;
        } else {
          const { data: created, error: createError } = await client
            .from('chat_conversations')
            .insert({ owner_id: currentUser.id })
            .select('id')
            .single();
          if (createError && createError.code !== '23505') throw createError;
          if (created) {
            conversationId = created.id;
          } else {
            const { data: raced, error: racedError } = await client
              .from('chat_conversations')
              .select('id')
              .eq('owner_id', currentUser.id)
              .single();
            if (racedError) throw racedError;
            conversationId = raced.id;
          }
        }

        await loadMessages();
        messageChannel = client
          .channel(`visitor-messages-${conversationId}`)
          .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'chat_messages',
            filter: `conversation_id=eq.${conversationId}`
          }, () => {
            loadMessages().catch((error) => {
              feedback.textContent = translate('cont.chat.backendUnavailable');
              console.error('Unable to reload contact messages.', error);
            });
          })
          .subscribe();
      }
      return conversationId;
    };

    const sendAudio = async (audio) => {
      if (!window.WLAB_BACKEND_CONFIGURED) return;
      if (audio.size > 10 * 1024 * 1024) throw new Error(translate('cont.chat.audioTooLarge'));
      await ensureConversation();
      const extension = audio.type.includes('ogg') ? 'ogg' : audio.type.includes('mp4') ? 'm4a' : 'webm';
      const path = `${currentUser.id}/${conversationId}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await client.storage.from('chat-attachments').upload(path, audio, {
        contentType: audio.type.split(';')[0] || 'audio/webm',
        upsert: false
      });
      if (uploadError) throw uploadError;

      const { error } = await client.from('chat_messages').insert({
        conversation_id: conversationId,
        sender_id: currentUser.id,
        content: '',
        media_path: path
      });
      if (error) throw error;
      feedback.textContent = translate('cont.chat.audioSent');
    };

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) {
        input.reportValidity();
        return;
      }

      if (!window.WLAB_BACKEND_CONFIGURED) {
        const content = document.createElement('p');
        content.textContent = text;
        const message = document.createElement('div');
        message.className = 'chat-message chat-message--user';
        const author = document.createElement('span');
        author.className = 'chat-message__author';
        author.textContent = translate('cont.chat.user');
        message.append(author, content);
        messages.appendChild(message);
        input.value = '';
        window.setTimeout(() => {
          const reply = document.createElement('div');
          reply.className = 'chat-message chat-message--assistant';
          const replyAuthor = document.createElement('span');
          replyAuthor.className = 'chat-message__author';
          replyAuthor.textContent = translate('cont.chat.assistant');
          const replyContent = document.createElement('p');
          replyContent.textContent = translate('cont.chat.reply');
          reply.append(replyAuthor, replyContent);
          messages.appendChild(reply);
          messages.scrollTop = messages.scrollHeight;
        }, 350);
        return;
      }

      feedback.textContent = translate('cont.chat.sending');
      try {
        await ensureConversation();
        const { error } = await client.from('chat_messages').insert({
          conversation_id: conversationId,
          sender_id: currentUser.id,
          content: text,
          media_path: null
        });
        if (error) throw error;
        input.value = '';
        feedback.textContent = '';
      } catch (error) {
        feedback.textContent = error.message || translate('cont.chat.backendUnavailable');
        console.error('Unable to send a contact message.', error);
      }
    });

    document.querySelectorAll('[data-call-preview]').forEach((button) => {
      button.addEventListener('click', async () => {
        if (!window.WLAB_BACKEND_CONFIGURED) {
          feedback.textContent = translate('cont.chat.callUnavailable');
          return;
        }
        const callWindow = window.open('about:blank', '_blank');
        if (!callWindow) {
          feedback.textContent = translate('cont.chat.popupBlocked');
          return;
        }
        feedback.textContent = translate('cont.chat.callStarting');
        try {
          const id = await ensureConversation();
          const { data, error } = await client.functions.invoke('create-daily-call', {
            body: {
              action: 'create',
              callType: button.dataset.callPreview,
              conversationId: id
            }
          });
          if (error) throw error;
          callWindow.location.href = `${data.roomUrl}?t=${encodeURIComponent(data.token)}`;
          feedback.textContent = translate('cont.chat.callStarted');
        } catch (error) {
          callWindow.close();
          feedback.textContent = error.message || translate('cont.chat.callUnavailable');
          console.error('Unable to start a contact call.', error);
        }
      });
    });

    let recorder;
    let activeStream;
    recordButton.addEventListener('click', async () => {
      if (recorder && recorder.state === 'recording') {
        recorder.stop();
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
        feedback.textContent = translate('cont.chat.recordingUnavailable');
        return;
      }

      try {
        activeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const chunks = [];
        recorder = new MediaRecorder(activeStream);
        recorder.addEventListener('dataavailable', (event) => {
          if (event.data.size) chunks.push(event.data);
        });
        recorder.addEventListener('stop', async () => {
          activeStream.getTracks().forEach((track) => track.stop());
          activeStream = null;
          recordButton.textContent = translate('cont.chat.record');

          const audio = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          if (!audio.size) {
            feedback.textContent = translate('cont.chat.recordingUnavailable');
            return;
          }

          const audioUrl = URL.createObjectURL(audio);
          const player = document.createElement('audio');
          player.controls = true;
          player.src = audioUrl;
          const download = document.createElement('a');
          download.className = 'btn btn--outline btn--sm';
          download.href = audioUrl;
          download.download = 'wlab-message-audio.webm';
          download.textContent = getSavedLang() === 'en' ? 'Download audio' : 'Télécharger l’audio';
          audioPreview.replaceChildren(player, download);
          audioPreview.hidden = false;
          feedback.textContent = translate('cont.chat.recorded');
          if (window.WLAB_BACKEND_CONFIGURED) {
            try {
              await sendAudio(audio);
            } catch (error) {
              feedback.textContent = error.message || translate('cont.chat.backendUnavailable');
              console.error('Unable to send recorded contact audio.', error);
            }
          }
        });
        recorder.start();
        recordButton.textContent = translate('cont.chat.stopRecord');
        feedback.textContent = '';
      } catch (error) {
        feedback.textContent = translate('cont.chat.recordingUnavailable');
        console.error('Unable to access the microphone for the contact audio preview.', error);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initLanguageSwitcher();
    initMobileMenu();
    initDropdowns();
    initProjectGallery();
    initProjectFilters();
    initReceiptPreview();
    initFaqAccordion();
    initContactAssistant();
  });
})();
