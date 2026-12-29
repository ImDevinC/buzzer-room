const applicationId = "4ADD4DE0";
const receiverOrigin = "https://buzzer.imdevinc.com";
const channel = "urn:x-cast:com.imdevinc.buzzer-room";

function loadSdk(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

export function setupCastSender(button, notice, getRoom) {
  if (!applicationId || location.origin !== receiverOrigin) return null;

  let context;
  function showNotice(text) {
    notice.hidden = !text;
    notice.textContent = text;
  }

  async function showRoomOnTv() {
    const room = getRoom();
    const current = context?.getCurrentSession();
    if (!current || !room) return;
    try {
      await current.sendMessage(channel, { type: "show-room", ...room });
      showNotice("");
    } catch {
      showNotice("Could not send the room to your TV. Stop casting and try again.");
    }
  }

  function stop() {
    if (context?.getCurrentSession()) context.endCurrentSession(true);
    showNotice("");
  }

  window.__onGCastApiAvailable = (available) => {
    if (!available) return;
    const { CastContext, CastContextEventType, CastState, SessionState } = cast.framework;
    context = CastContext.getInstance();
    const updateButton = () => {
      const state = context.getCastState();
      button.hidden = state === CastState.NO_DEVICES;
      button.textContent = state === CastState.CONNECTED ? "Stop casting" : "Cast to TV";
    };
    context.addEventListener(CastContextEventType.CAST_STATE_CHANGED, updateButton);
    context.addEventListener(CastContextEventType.SESSION_STATE_CHANGED, ({ sessionState }) => {
      if (sessionState === SessionState.SESSION_STARTED || sessionState === SessionState.SESSION_RESUMED) {
        void showRoomOnTv();
      }
    });
    context.setOptions({
      receiverApplicationId: applicationId,
      autoJoinPolicy: chrome.cast.AutoJoinPolicy.TAB_AND_ORIGIN_SCOPED,
      defaultActionPolicy: chrome.cast.DefaultActionPolicy.CAST_THIS_TAB,
    });
    updateButton();
  };

  button.addEventListener("click", async () => {
    if (!context || !getRoom()) return;
    showNotice("");
    button.disabled = true;
    try {
      if (context.getCurrentSession()) stop();
      else await context.requestSession();
    } catch (error) {
      if (error !== chrome.cast.ErrorCode.CANCEL) {
        showNotice("Could not connect to your TV. Check that it is on the same Wi-Fi network.");
      }
    } finally {
      button.disabled = false;
    }
  });

  void loadSdk("https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1")
    .catch(() => {
      // The browser display is still available if the Cast SDK fails to load.
    });
  return { showRoomOnTv, stop };
}

export async function startCastReceiver(showRoom) {
  await loadSdk("https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js");
  const { CastReceiverContext, CastReceiverOptions, system } = cast.framework;
  const context = CastReceiverContext.getInstance();
  context.addCustomMessageListener(channel, ({ data }) => {
    if (data?.type === "show-room" && typeof data.code === "string" && /^\d{5}$/.test(data.code) &&
        typeof data.room === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.room)) {
      showRoom(data.code, data.room);
    }
  });
  const options = new CastReceiverOptions();
  options.customNamespaces = { [channel]: system.MessageType.JSON };
  options.disableIdleTimeout = true;
  context.start(options);
}
