(function () {
  const login = document.getElementById('adminLogin');
  if (!login) return;

  const loginForm = document.getElementById('adminLoginForm');
  const loginFeedback = document.getElementById('adminLoginFeedback');
  const configNotice = document.getElementById('adminConfigNotice');
  const dashboard = document.getElementById('adminDashboard');
  const galleryForm = document.getElementById('adminGalleryForm');
  const galleryItems = document.getElementById('adminGalleryItems');
  const galleryFeedback = document.getElementById('adminGalleryFeedback');
  const conversationsList = document.getElementById('adminConversations');
  const chatMessages = document.getElementById('adminChatMessages');
  const replyForm = document.getElementById('adminReplyForm');
  const replyInput = document.getElementById('adminReply');
  const chatFeedback = document.getElementById('adminChatFeedback');
  const callsList = document.getElementById('adminCallRequests');
  const callsFeedback = document.getElementById('adminCallsFeedback');
  const recordAudioButton = document.getElementById('adminRecordAudio');
  const galleryCategories = {
    infographie: 'Infographie & Design',
    programmation: 'Programmation',
    securite: 'Cybersécurité',
    entrepreneuriat: 'Entrepreneuriat',
    it: 'IT Engineer & Cloud'
  };

  let client;
  let currentUser;
  let selectedConversation;
  let messageChannel;
  let inboxChannel;
  let recorder;
  let mediaStream;

  function showError(target, error, fallback) {
    target.textContent = error && error.message ? error.message : fallback;
    if (error) console.error(fallback, error);
  }

  async function requireAdmin() {
    const { data, error } = await client.rpc('is_gallery_admin');
    if (error) throw error;
    if (!data) throw new Error('Ce compte n’est pas autorisé à administrer le portfolio.');
  }

  function setDashboardVisible(visible) {
    login.hidden = visible;
    dashboard.hidden = !visible;
  }

  function makeButton(text, className, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className || 'btn btn--outline btn--sm';
    button.textContent = text;
    button.addEventListener('click', action);
    return button;
  }

  async function loadGallery() {
    galleryItems.replaceChildren();
    const { data, error } = await client
      .from('gallery_images')
      .select('id,title,alt_text,category,storage_path,is_published,created_at')
      .order('sort_order')
      .order('created_at', { ascending: false });
    if (error) throw error;

    for (const item of data) {
      const { data: image } = client.storage.from('portfolio-gallery').getPublicUrl(item.storage_path);
      const row = document.createElement('article');
      row.className = 'admin-gallery-item';
      const thumbnail = document.createElement('img');
      thumbnail.src = image.publicUrl;
      thumbnail.alt = item.alt_text;
      const details = document.createElement('div');
      details.className = 'admin-gallery-item__details';
      const title = document.createElement('strong');
      title.textContent = item.title;
      const category = document.createElement('p');
      category.textContent = galleryCategories[item.category] || item.category;
      const status = document.createElement('p');
      status.textContent = item.is_published ? 'Publié' : 'Brouillon';
      details.append(title, category, status);
      const actions = document.createElement('div');
      actions.className = 'admin-gallery-item__actions';
      const publishLabel = document.createElement('label');
      publishLabel.className = 'form-consent';
      const publishInput = document.createElement('input');
      publishInput.type = 'checkbox';
      publishInput.checked = item.is_published;
      publishInput.addEventListener('change', async () => {
        publishInput.disabled = true;
        const { error: updateError } = await client
          .from('gallery_images')
          .update({ is_published: publishInput.checked })
          .eq('id', item.id);
        if (updateError) {
          publishInput.checked = item.is_published;
          showError(galleryFeedback, updateError, 'Impossible de modifier la publication.');
        } else {
          galleryFeedback.textContent = 'Statut de publication mis à jour.';
          await loadGallery();
        }
      });
      const publishText = document.createElement('span');
      publishText.textContent = 'Publié';
      publishLabel.append(publishInput, publishText);
      const deleteButton = makeButton('Supprimer', 'btn btn--outline btn--sm', async () => {
        if (!window.confirm(`Supprimer « ${item.title} » de la galerie ?`)) return;
        const { error: deleteRowError } = await client.from('gallery_images').delete().eq('id', item.id);
        if (deleteRowError) {
          showError(galleryFeedback, deleteRowError, 'Impossible de supprimer cette image.');
          return;
        }
        const { error: deleteFileError } = await client.storage
          .from('portfolio-gallery')
          .remove([item.storage_path]);
        if (deleteFileError) {
          showError(galleryFeedback, deleteFileError, 'L’image a été retirée de la galerie mais le fichier n’a pas pu être supprimé.');
          return;
        }
        galleryFeedback.textContent = 'Image supprimée.';
        await loadGallery();
      });
      actions.append(publishLabel, deleteButton);
      row.append(thumbnail, details, actions);
      galleryItems.appendChild(row);
    }
  }

  async function loadConversations() {
    const { data, error } = await client
      .from('chat_conversations')
      .select('id,owner_id,created_at,last_message_at')
      .order('last_message_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    conversationsList.replaceChildren();

    if (!data.length) {
      const empty = document.createElement('p');
      empty.className = 'card-text';
      empty.textContent = 'Aucune conversation pour le moment.';
      conversationsList.appendChild(empty);
      return;
    }

    data.forEach((conversation) => {
      const button = makeButton('', 'admin-list-item admin-conversation-button', async () => {
        selectedConversation = conversation;
        conversationsList.querySelectorAll('button').forEach((item) => item.classList.remove('active'));
        button.classList.add('active');
        await loadMessages(conversation);
        subscribeToConversation(conversation.id);
      });
      const details = document.createElement('span');
      details.className = 'admin-list-item__details';
      const owner = document.createElement('strong');
      owner.textContent = `Client ${conversation.owner_id.slice(0, 8)}`;
      const updated = document.createElement('p');
      updated.textContent = new Date(conversation.last_message_at).toLocaleString();
      details.append(owner, updated);
      button.appendChild(details);
      conversationsList.appendChild(button);
    });

    if (selectedConversation) {
      const current = data.find((item) => item.id === selectedConversation.id);
      if (current) {
        selectedConversation = current;
        await loadMessages(current);
      }
    }
  }

  async function renderMessage(message, conversation) {
    const row = document.createElement('div');
    const isClient = message.sender_id === conversation.owner_id;
    row.className = `chat-message chat-message--${isClient ? 'user' : 'assistant'}`;
    const author = document.createElement('span');
    author.className = 'chat-message__author';
    author.textContent = isClient ? `Client ${conversation.owner_id.slice(0, 8)}` : 'W-LAB';
    row.appendChild(author);

    if (message.content) {
      const text = document.createElement('p');
      text.textContent = message.content;
      row.appendChild(text);
    }

    if (message.media_path) {
      const { data, error } = await client.storage
        .from('chat-attachments')
        .createSignedUrl(message.media_path, 3600);
      if (error) throw error;
      const audio = document.createElement('audio');
      audio.controls = true;
      audio.src = data.signedUrl;
      row.appendChild(audio);
    }
    chatMessages.appendChild(row);
  }

  async function loadMessages(conversation) {
    chatMessages.replaceChildren();
    const { data, error } = await client
      .from('chat_messages')
      .select('id,sender_id,content,media_path,created_at')
      .eq('conversation_id', conversation.id)
      .order('created_at');
    if (error) throw error;

    for (const message of data) {
      await renderMessage(message, conversation);
    }
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function subscribeToConversation(conversationId) {
    if (messageChannel) client.removeChannel(messageChannel);
    messageChannel = client
      .channel(`admin-messages-${conversationId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `conversation_id=eq.${conversationId}`
      }, async () => {
        if (!selectedConversation) return;
        try {
          await loadMessages(selectedConversation);
          await loadConversations();
        } catch (error) {
          showError(chatFeedback, error, 'Impossible de recharger les messages.');
        }
      })
      .subscribe();
  }

  async function sendReply(content, audioBlob) {
    if (!selectedConversation) {
      chatFeedback.textContent = 'Sélectionnez une conversation avant de répondre.';
      return;
    }

    let mediaPath = null;
    if (audioBlob) {
      const extension = audioBlob.type.includes('ogg') ? 'ogg' : audioBlob.type.includes('mp4') ? 'm4a' : 'webm';
      mediaPath = `${currentUser.id}/${selectedConversation.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await client.storage.from('chat-attachments').upload(mediaPath, audioBlob, {
        contentType: audioBlob.type.split(';')[0] || 'audio/webm',
        upsert: false
      });
      if (uploadError) throw uploadError;
    }

    const { error } = await client.from('chat_messages').insert({
      conversation_id: selectedConversation.id,
      sender_id: currentUser.id,
      content,
      media_path: mediaPath
    });
    if (error) throw error;
    chatFeedback.textContent = 'Réponse envoyée.';
    replyInput.value = '';
  }

  async function loadCallRequests() {
    const { data, error } = await client
      .from('call_requests')
      .select('id,conversation_id,owner_id,call_type,status,created_at,expires_at')
      .in('status', ['waiting', 'active'])
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });
    if (error) throw error;
    callsList.replaceChildren();

    if (!data.length) {
      const empty = document.createElement('p');
      empty.className = 'card-text';
      empty.textContent = 'Aucun appel en attente.';
      callsList.appendChild(empty);
      return;
    }

    data.forEach((call) => {
      const row = document.createElement('div');
      row.className = 'admin-list-item';
      const details = document.createElement('span');
      details.className = 'admin-list-item__details';
      const title = document.createElement('strong');
      title.textContent = `${call.call_type === 'video' ? 'Appel vidéo' : 'Appel audio'} — client ${call.owner_id.slice(0, 8)}`;
      const time = document.createElement('p');
      time.textContent = `Statut : ${call.status} · ${new Date(call.created_at).toLocaleString()}`;
      details.append(title, time);
      const joinButton = makeButton('Rejoindre l’appel', 'btn btn--primary btn--sm', async () => {
        const callWindow = window.open('about:blank', '_blank');
        if (!callWindow) {
          callsFeedback.textContent = 'Autorisez les fenêtres contextuelles pour rejoindre l’appel.';
          return;
        }

        callsFeedback.textContent = 'Connexion à l’appel…';
        const { data: result, error: joinError } = await client.functions.invoke('create-daily-call', {
          body: { action: 'join', callId: call.id }
        });
        if (joinError) {
          callWindow.close();
          showError(callsFeedback, joinError, 'Impossible de rejoindre l’appel.');
          return;
        }
        callWindow.location.href = `${result.roomUrl}?t=${encodeURIComponent(result.token)}`;
        callsFeedback.textContent = 'Ouverture de l’appel.';
      });
      row.append(details, joinButton);
      callsList.appendChild(row);
    });
  }

  function subscribeToInbox() {
    inboxChannel = client
      .channel('admin-inbox-updates')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, async () => {
        try {
          await loadConversations();
        } catch (error) {
          showError(chatFeedback, error, 'Impossible de recharger les conversations.');
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'call_requests' }, async () => {
        try {
          await loadCallRequests();
        } catch (error) {
          showError(callsFeedback, error, 'Impossible de recharger les appels.');
        }
      })
      .subscribe();
  }

  async function handleLogin(event) {
    event.preventDefault();
    loginFeedback.textContent = '';
    const formData = new FormData(loginForm);
    const { data, error } = await client.auth.signInWithPassword({
      email: formData.get('email'),
      password: formData.get('password')
    });
    if (error) {
      showError(loginFeedback, error, 'Connexion impossible.');
      return;
    }

    try {
      await requireAdmin();
      currentUser = data.user;
      document.getElementById('adminAccountLabel').textContent = currentUser.email || 'Compte administrateur';
      setDashboardVisible(true);
      await Promise.all([loadGallery(), loadConversations(), loadCallRequests()]);
      subscribeToInbox();
    } catch (adminError) {
      await client.auth.signOut();
      showError(loginFeedback, adminError, 'Ce compte ne dispose pas des droits administrateur.');
    }
  }

  async function handleGalleryUpload(event) {
    event.preventDefault();
    galleryFeedback.textContent = '';
    if (!galleryForm.reportValidity()) return;

    const file = document.getElementById('adminGalleryFile').files[0];
    if (!file || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      galleryFeedback.textContent = 'Choisissez une image JPG, PNG, WebP ou GIF.';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      galleryFeedback.textContent = 'L’image dépasse la limite de 5 Mo.';
      return;
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-100);
    const storagePath = `${currentUser.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await client.storage.from('portfolio-gallery').upload(storagePath, file, {
      contentType: file.type,
      upsert: false
    });
    if (uploadError) {
      showError(galleryFeedback, uploadError, 'Impossible de téléverser cette image.');
      return;
    }

    const { error: insertError } = await client.from('gallery_images').insert({
      title: document.getElementById('adminGalleryTitleInput').value.trim(),
      alt_text: document.getElementById('adminGalleryAlt').value.trim(),
      category: document.getElementById('adminGalleryCategory').value,
      storage_path: storagePath,
      is_published: document.getElementById('adminGalleryPublished').checked,
      created_by: currentUser.id
    });
    if (insertError) {
      const { error: cleanupError } = await client.storage.from('portfolio-gallery').remove([storagePath]);
      if (cleanupError) console.error('Unable to remove the image after its metadata insert failed.', cleanupError);
      showError(galleryFeedback, insertError, 'L’image a été téléversée mais sa fiche n’a pas pu être enregistrée.');
      return;
    }

    galleryForm.reset();
    document.getElementById('adminGalleryPublished').checked = true;
    galleryFeedback.textContent = 'Image ajoutée à la galerie.';
    await loadGallery();
  }

  async function toggleAudioRecording() {
    if (recorder && recorder.state === 'recording') {
      recorder.stop();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      chatFeedback.textContent = 'L’enregistrement audio n’est pas pris en charge par ce navigateur.';
      return;
    }

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      recorder = new MediaRecorder(mediaStream);
      recorder.addEventListener('dataavailable', (event) => {
        if (event.data.size) chunks.push(event.data);
      });
      recorder.addEventListener('stop', async () => {
        mediaStream.getTracks().forEach((track) => track.stop());
        mediaStream = null;
        recordAudioButton.textContent = 'Enregistrer un audio';
        const audio = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (!audio.size) {
          chatFeedback.textContent = 'Aucun audio n’a été enregistré.';
          return;
        }

        try {
          await sendReply('', audio);
          chatFeedback.textContent = 'Message audio envoyé.';
          await loadMessages(selectedConversation);
        } catch (error) {
          showError(chatFeedback, error, 'Impossible d’envoyer le message audio.');
        }
      });
      recorder.start();
      recordAudioButton.textContent = 'Arrêter l’enregistrement';
    } catch (error) {
      showError(chatFeedback, error, 'Impossible d’accéder au microphone.');
    }
  }

  async function boot() {
    if (!window.WLAB_BACKEND_CONFIGURED) return;
    configNotice.hidden = true;
    loginFeedback.textContent = 'Connexion au backend…';
    try {
      client = await window.WLAB_BACKEND_READY;
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      if (data.session) {
        await requireAdmin();
        currentUser = data.session.user;
        document.getElementById('adminAccountLabel').textContent = currentUser.email || 'Compte administrateur';
        setDashboardVisible(true);
        await Promise.all([loadGallery(), loadConversations(), loadCallRequests()]);
        subscribeToInbox();
      } else {
        loginFeedback.textContent = '';
      }
    } catch (error) {
      showError(loginFeedback, error, 'Impossible de se connecter au backend.');
      setDashboardVisible(false);
    }
  }

  loginForm.addEventListener('submit', (event) => {
    if (!client) {
      event.preventDefault();
      loginFeedback.textContent = 'Configurez Supabase avant de vous connecter.';
      return;
    }
    handleLogin(event);
  });

  galleryForm.addEventListener('submit', handleGalleryUpload);
  replyForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!replyForm.reportValidity()) return;
    try {
      await sendReply(replyInput.value.trim(), null);
    } catch (error) {
      showError(chatFeedback, error, 'Impossible d’envoyer la réponse.');
    }
  });
  recordAudioButton.addEventListener('click', toggleAudioRecording);

  document.getElementById('adminLogout').addEventListener('click', async () => {
    if (messageChannel) await client.removeChannel(messageChannel);
    if (inboxChannel) await client.removeChannel(inboxChannel);
    const { error } = await client.auth.signOut();
    if (error) {
      showError(loginFeedback, error, 'Impossible de fermer la session.');
      return;
    }
    currentUser = null;
    selectedConversation = null;
    setDashboardVisible(false);
  });

  if (window.WLAB_BACKEND_CONFIGURED) boot();
})();
