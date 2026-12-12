(() => {
  const { metro, commands, ui } = vendetta;
  let unregister;
  const toast = (text) => ui.toasts.showToast(text);

  async function execute(args) {
    const raw = String(args.find((a) => a.name === "id")?.value ?? "");
    const id = raw.match(/\d{17,20}/)?.[0];
    if (!id) return toast("ID không hợp lệ");
    let step = "tải user";
    try {
      const users = metro.findByProps("getUser", "fetchProfile");
      const store = metro.findByStoreName("UserStore");
      let user = store?.getUser(id);
      if (!user) {
        if (!users) return toast("Không tìm thấy hàm tải user trên bản này");
        await users.getUser(id);
        user = store?.getUser(id);
      }
      if (user) toast("Username: " + user.username);
      step = "mở profile";
      const sheet = metro.findByProps("showUserProfile");
      if (!sheet) return toast("Không tìm thấy giao diện profile trên bản này");
      sheet.showUserProfile({ userId: id });
    } catch (e) {
      vendetta.logger.error(e);
      toast("Lỗi " + step + ": " + (e?.status ?? "") + " " + (e?.body?.message ?? e?.message ?? String(e)));
    }
  }

  const seen = new Set();
  const queue = [];
  let busy = false;
  let active = false;
  const EVENTS = ["LOAD_MESSAGES_SUCCESS", "MESSAGE_CREATE"];

  async function drain() {
    if (busy) return;
    busy = true;
    while (active && queue.length) {
      const id = queue.shift();
      try {
        const users = metro.findByProps("getUser", "fetchProfile");
        if (users) await users.getUser(id);
        else await metro.findByProps("fetchProfile")?.fetchProfile(id);
      } catch (e) {
        vendetta.logger.log("Không tải được user " + id);
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    busy = false;
  }

  function scan(messages) {
    const store = metro.findByStoreName("UserStore");
    for (const m of messages) {
      for (const [, id] of String(m?.content ?? "").matchAll(/<@!?(\d{17,20})>/g)) {
        if (seen.has(id) || store?.getUser(id)) continue;
        seen.add(id);
        queue.push(id);
      }
    }
    drain();
  }

  const onEvent = (e) => scan(e.messages ?? [e.message]);

  return {
    onLoad() {
      active = true;
      for (const type of EVENTS) metro.common.FluxDispatcher.subscribe(type, onEvent);
      const channelId = metro.findByStoreName("SelectedChannelStore")?.getChannelId();
      const loaded = metro.findByStoreName("MessageStore")?.getMessages(channelId);
      scan(loaded?.toArray?.() ?? []);

      unregister = commands.registerCommand({
        name: "whois",
        displayName: "whois",
        description: "Xem profile theo ID",
        displayDescription: "Xem profile theo ID",
        applicationId: "-1",
        inputType: 1,
        type: 1,
        options: [{
          name: "id",
          displayName: "id",
          description: "ID hoặc mention",
          displayDescription: "ID hoặc mention",
          type: 3,
          required: true,
        }],
        execute,
      });
    },
    onUnload() {
      active = false;
      queue.length = 0;
      for (const type of EVENTS) metro.common.FluxDispatcher.unsubscribe(type, onEvent);
      unregister?.();
    },
  };
})()
