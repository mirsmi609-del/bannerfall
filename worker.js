const DEFAULT_GAME_URL = 'https://mirsmi609-del.github.io/bannerfall/';

// Yangi o'yin qo'shish uchun shu ro'yxatga yana bitta qator yozing.
const games = (env) => [
  {
    id: 'bannerfall',
    name: '🏰 Bannerfall Keep',
    about: "Qal'angizni dushman to'lqinlaridan himoya qiling!\n\n⚔️ 4 xil qo'shin\n👹 Har 10-to'lqinda boss\n🗺 4 ta qirollik\n⬆️ Qal'a, minora va askarlarni kuchaytirish",
    url: env.GAME_URL || DEFAULT_GAME_URL
  }
];

async function api(env, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  });
  const j = await r.json();
  if (!j.ok) console.log(method, j.description);
  return j;
}

const listMessage = (env) => ({
  text: "🎮 O'yinlar ro'yxati\n\nO'ynamoqchi bo'lgan o'yin nomini bosing:",
  reply_markup: { inline_keyboard: games(env).map((g) => [{ text: g.name, callback_data: 'game:' + g.id }]) }
});

async function handle(env, update) {
  const q = update.callback_query;
  if (q) {
    await api(env, 'answerCallbackQuery', { callback_query_id: q.id });
    if (!q.message) return;
    const at = { chat_id: q.message.chat.id, message_id: q.message.message_id };
    if (q.data === 'list') return api(env, 'editMessageText', { ...at, ...listMessage(env) });
    const g = games(env).find((x) => 'game:' + x.id === q.data);
    if (!g) return;
    return api(env, 'editMessageText', {
      ...at, text: `${g.name}\n\n${g.about}`,
      reply_markup: { inline_keyboard: [[{ text: "▶️ O'ynash", web_app: { url: g.url } }], [{ text: '⬅️ Orqaga', callback_data: 'list' }]] }
    });
  }
  const m = update.message;
  if (!m || !m.text) return;
  if (m.chat.type !== 'private') {
    if (/^\/(start|games)/.test(m.text)) return api(env, 'sendMessage', { chat_id: m.chat.id, text: "O'ynash uchun botga shaxsiy xabar yozing." });
    return;
  }
  return api(env, 'sendMessage', { chat_id: m.chat.id, ...listMessage(env) });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.BOT_TOKEN || !env.SECRET) return new Response("BOT_TOKEN yoki SECRET sozlanmagan.", { status: 500 });

    if (url.pathname === '/setup') {
      if (url.searchParams.get('key') !== env.SECRET) return new Response("Kalit noto'g'ri.", { status: 403 });
      const results = [
        await api(env, 'setWebhook', { url: url.origin + '/webhook', secret_token: env.SECRET, allowed_updates: ['message', 'callback_query'] }),
        await api(env, 'setMyCommands', { commands: [{ command: 'start', description: "O'yinlar ro'yxati" }, { command: 'games', description: "O'yinlar" }] }),
        await api(env, 'setChatMenuButton', { menu_button: { type: 'web_app', text: "O'ynash", web_app: { url: env.GAME_URL || DEFAULT_GAME_URL } } })
      ];
      const bad = results.filter((r) => !r.ok);
      return new Response(bad.length ? 'Xato: ' + bad.map((r) => r.description).join('; ') : "Tayyor! Endi botga /start yozing.", {
        status: bad.length ? 500 : 200, headers: { 'content-type': 'text/plain; charset=utf-8' }
      });
    }

    if (url.pathname === '/webhook' && request.method === 'POST') {
      if (request.headers.get('x-telegram-bot-api-secret-token') !== env.SECRET) return new Response('forbidden', { status: 403 });
      try { await handle(env, await request.json()); } catch (e) { console.log(String(e)); }
      return new Response('ok');
    }
    return new Response('Bannerfall bot ishlayapti.', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
};
