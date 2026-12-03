(function () {
  const config = window.WLAB_BACKEND_CONFIG || {};
  const isConfigured = Boolean(config.supabaseUrl && config.supabaseAnonKey);

  window.WLAB_BACKEND_CONFIGURED = isConfigured;
  window.WLAB_BACKEND_ERROR = null;
  window.WLAB_BACKEND_READY = isConfigured
    ? import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')
      .then(({ createClient }) => createClient(config.supabaseUrl, config.supabaseAnonKey))
      .catch((error) => {
        window.WLAB_BACKEND_ERROR = error;
        console.error('Unable to load the Supabase client.', error);
        return null;
      })
    : Promise.resolve(null);
})();
