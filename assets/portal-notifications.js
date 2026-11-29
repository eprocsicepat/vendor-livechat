function createPortalNotifications({ api, activeTopic, onChange, onHelp, activityOnly = false }) {
  const newTabId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, "0")).join("");
  const tabId = newTabId();
  let revision = 0;
  let previousTopic = null;
  let accountId = null;
  let accountVersion = 0;
  let publicKey = null;
  let sound = true;
  let deviceEnabled = false;
  let deviceChecked = false;
  let settingsReady = false;
  let settingsRequest = null;
  let operation = null;
  let registrationPromise = null;
  let pushRestoreDisabled = false;
  let audioContext = null;
  let audioBufferRequest = null;
  const recentMessages = new Set();

  function pushSupported() {
    return isSecureContext && "serviceWorker" in navigator &&
      "PushManager" in window && "Notification" in window;
  }

  function ensureRegistration() {
    if (!registrationPromise) {
      registrationPromise = navigator.serviceWorker.register("/sw.js")
        .catch(error => { registrationPromise = null; throw error; });
    }
    return registrationPromise;
  }

  function usesApplicationKey(subscription) {
    const expected = decodeApplicationKey(publicKey);
    const existing = new Uint8Array(subscription.options.applicationServerKey || []);
    return existing.length === expected.length && existing.every((byte, index) => byte === expected[index]);
  }

  async function refreshSettings() {
    if (activityOnly || !accountId || settingsRequest || operation) return;
    const userId = accountId;
    const request = {};
    settingsRequest = request;
    try {
      const config = await api("/api/push/config", { signal: AbortSignal.timeout(10000) });
      if (settingsRequest !== request) return;
      publicKey = config.publicKey;
      sound = config.notificationSound !== false;
      settingsReady = true;
      onChange();
      let enabled = false;
      if (publicKey && pushSupported() && Notification.permission === "granted") {
        const registration = await ensureRegistration();
        const subscription = await registration.pushManager.getSubscription();
        if (settingsRequest !== request) return;
        if (subscription && usesApplicationKey(subscription)) {
          const status = await api("/api/push/status", {
            method: "POST",
            body: { endpoint: subscription.endpoint, expectedUserId: userId },
            signal: AbortSignal.timeout(10000),
          });
          enabled = status.enabled === true;
          if (!enabled && !pushRestoreDisabled) {
            await api("/api/push/subscribe", {
              method: "POST", body: { ...subscription.toJSON(), expectedUserId: userId },
              signal: AbortSignal.timeout(10000),
            });
            enabled = true;
          }
        }
      }
      if (settingsRequest !== request) return;
      deviceEnabled = enabled;
      deviceChecked = true;
    } catch {
      // Retain the previous setting if the connection is temporarily unavailable.
    } finally {
      if (settingsRequest === request) {
        settingsRequest = null;
        onChange();
      }
    }
  }

  function setAccount(userId) {
    if (accountId === userId) return;
    if (!activityOnly && accountId && "serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistration("/")
        .then(registration => registration?.getNotifications())
        .then(notifications => notifications?.forEach(notification => {
          if (notification.tag.startsWith("vdp-topic:")) notification.close();
        }))
        .catch(() => {});
    }
    accountId = userId;
    accountVersion++;
    previousTopic = null;
    publicKey = null;
    sound = true;
    deviceEnabled = false;
    deviceChecked = false;
    settingsReady = false;
    settingsRequest = null;
    operation = null;
    pushRestoreDisabled = false;
    recentMessages.clear();
    if (userId) void refreshSettings();
  }

  function updateControls() {
    if (activityOnly) return;
    const soundButton = document.getElementById("portal-sound-toggle");
    if (soundButton) {
      soundButton.textContent = `Suara notifikasi: ${sound ? "ON" : "OFF"}`;
      soundButton.disabled = !settingsReady || operation === "sound";
    }
    const pushButton = document.getElementById("portal-push-toggle");
    if (pushButton) {
      pushButton.textContent = settingsReady && pushSupported() && !publicKey
        ? "Notifikasi perangkat belum tersedia"
        : deviceEnabled ? "Status Notifikasi : Aktif" : "Status Notifikasi : Tidak Aktif";
      pushButton.disabled = operation === "push" || (pushSupported() &&
        (!settingsReady || !publicKey || (Notification.permission === "granted" && !deviceChecked)));
    }
  }

  async function toggleSound() {
    if (activityOnly || !accountId || !settingsReady || operation) return;
    const userId = accountId;
    const version = accountVersion;
    operation = "sound";
    settingsRequest = null;
    onChange();
    try {
      const data = await api("/api/push/preferences", {
        method: "PATCH", body: { notificationSound: !sound, expectedUserId: userId },
        signal: AbortSignal.timeout(10000),
      });
      if (version === accountVersion) sound = data.notificationSound !== false;
    } finally {
      if (version === accountVersion) {
        operation = null;
        onChange();
        if (!deviceChecked) void refreshSettings();
      }
    }
  }

  function decodeApplicationKey(value) {
    const encoded = value.replaceAll("-", "+").replaceAll("_", "/");
    return Uint8Array.from(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=")),
      character => character.charCodeAt(0));
  }

  async function togglePush() {
    if (activityOnly || !accountId || operation) return;
    if (!pushSupported()) { onHelp(); return; }
    if (!publicKey) throw new Error("Notifikasi perangkat belum tersedia di portal ini.");
    const userId = accountId;
    const version = accountVersion;
    operation = "push";
    settingsRequest = null;
    onChange();
    try {
      if (!deviceEnabled && await Notification.requestPermission() !== "granted") {
        throw new Error("Izinkan notifikasi Discussion Portal di pengaturan browser atau perangkat.");
      }
      const installed = await ensureRegistration();
      const registration = installed.active ? installed : await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (version !== accountVersion) return;
      if (deviceEnabled) {
        if (subscription) {
          await api("/api/push/subscribe", {
            method: "DELETE", body: { endpoint: subscription.endpoint, expectedUserId: userId },
            signal: AbortSignal.timeout(10000),
          });
          if (version !== accountVersion) return;
        }
        deviceEnabled = false;
        pushRestoreDisabled = true;
        deviceChecked = true;
        return "Notifikasi perangkat dinonaktifkan.";
      }
      const applicationServerKey = decodeApplicationKey(publicKey);
      if (subscription && !usesApplicationKey(subscription)) {
        await subscription.unsubscribe();
        if (version !== accountVersion) return;
        subscription = null;
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      }
      if (version !== accountVersion) return;
      await api("/api/push/subscribe", {
        method: "POST", body: { ...subscription.toJSON(), expectedUserId: userId },
        signal: AbortSignal.timeout(10000),
      });
      if (version !== accountVersion) return;
      deviceEnabled = true;
      deviceChecked = true;
      return "Notifikasi perangkat diaktifkan.";
    } finally {
      if (version === accountVersion) {
        operation = null;
        onChange();
        void refreshSettings();
      }
    }
  }

  function reportActivity({ heartbeat = false, leaving = false } = {}) {
    if (!accountId) return;
    const topicId = leaving || document.visibilityState !== "visible" ? null : activeTopic();
    if (topicId === previousTopic && !(heartbeat && topicId)) return;
    previousTopic = topicId;
    revision = Math.max(Date.now() * 1000, revision + 1);
    void api("/api/push/activity", {
      method: "PATCH",
      keepalive: true,
      body: { tabId, topicId, revision, expectedUserId: accountId },
    }).catch(() => {});
  }

  function unlockAudio(event) {
    if (activityOnly || !event.isTrusted || !accountId) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
      audioContext ||= new Context();
      if (audioContext.state !== "running") void audioContext.resume().catch(() => {});
    } catch { /* Audio is optional when the browser does not allow it. */ }
  }

  async function playSound() {
    const version = accountVersion;
    const allowed = () => !activityOnly && accountId && version === accountVersion && sound &&
      document.visibilityState === "visible" && audioContext?.state === "running";
    if (!allowed()) return;
    try {
      audioBufferRequest ||= fetch("/media/notifikasi.mp3").then(async response => {
        if (!response.ok) throw Error("Audio not available");
        return audioContext.decodeAudioData(await response.arrayBuffer());
      }).catch(error => { audioBufferRequest = null; throw error; });
      const buffer = await audioBufferRequest;
      if (!allowed()) return;
      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContext.destination);
      source.start();
    } catch { /* The next notification can retry loading the sound. */ }
  }

  function onTopicMessage({ topicId, messageId }) {
    if (typeof topicId !== "string" || !topicId) return;
    onNotice(messageId, topicId);
  }

  function onNotice(messageId, topicId = null) {
    if (activityOnly || !accountId || typeof messageId !== "string" ||
        recentMessages.has(messageId)) return;
    recentMessages.add(messageId);
    if (recentMessages.size > 50) recentMessages.delete(recentMessages.values().next().value);
    // A device already receiving Web Push uses the system sound for that event.
    const version = accountVersion;
    const canPlay = () => version === accountVersion && sound && (!topicId || activeTopic() !== topicId) &&
      document.visibilityState === "visible" && audioContext?.state === "running" &&
      !(topicId && pushSupported() && Notification.permission === "granted" && (!deviceChecked || deviceEnabled));
    if (!canPlay()) return;
    const mark = `vdp-topic-audio:${accountId}`;
    const playOnce = () => {
      if (!canPlay()) return;
      try {
        const events = JSON.parse(localStorage.getItem(mark) || "[]");
        if (events.includes(messageId)) return;
        localStorage.setItem(mark, JSON.stringify([...events.slice(-39), messageId]));
      } catch { /* Per-tab deduplication still applies without browser storage. */ }
      playSound();
    };
    if (navigator.locks) {
      void navigator.locks.request(mark, playOnce).catch(() => {});
    } else playOnce();
  }

  if (!activityOnly) {
    document.addEventListener("click", unlockAudio);
    document.addEventListener("keydown", unlockAudio);
  }
  document.addEventListener("visibilitychange", () => {
    reportActivity();
    if (document.visibilityState === "visible") void refreshSettings();
  });
  window.addEventListener("pagehide", () => reportActivity({ leaving: true }));
  window.addEventListener("pageshow", () => reportActivity({ heartbeat: true }));
  window.addEventListener("online", () => {
    reportActivity({ heartbeat: true });
    void refreshSettings();
  });
  setInterval(() => reportActivity({ heartbeat: true }), 20000);

  return { setAccount, refreshSettings, updateControls, toggleSound, togglePush,
    reportActivity, onTopicMessage, onNotice, playSound };
}
