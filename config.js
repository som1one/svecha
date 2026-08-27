/* Единственное место с ключами. Пока поля пустые — сайт работает в demo-режиме:
   заявки складываются в localStorage браузера, чтобы форму и панель можно было
   потрогать до заведения базы. Заполните два поля — и бронь уйдёт в Supabase. */
window.SVECHA_CONFIG = {
  /* Settings → API → Project URL, вида https://xxxxxxxx.supabase.co */
  supabaseUrl: '',
  /* Settings → API → Project API keys → anon public. Публичный, его можно держать в JS:
     доступ ограничен политиками RLS из db/schema.sql. Service-role ключ сюда класть нельзя. */
  supabaseAnonKey: '',

  /* Пароль входа в demo-панель. В боевом режиме не используется — там вход
     по учётной записи Supabase Auth. */
  demoPassword: 'svecha',

  /* Телефон для фолбэка, если заявка не ушла */
  phone: '+375 29 829-12-91',
  phoneHref: 'tel:+375298291291'
};
