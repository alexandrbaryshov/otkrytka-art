export function validBuyerEmail(value) {
  const [user, domain, ...extra] = value.trim().toLowerCase().split('@');
  return !extra.length && !!domain && user.length <= 64 &&
    /^[a-z0-9_%+-]+(?:\.[a-z0-9_%+-]+)*$/i.test(user) &&
    /^(?:[a-zа-яё0-9](?:[a-zа-яё0-9-]{0,61}[a-zа-яё0-9])?\.)+(?:com|ru|рф|xn--p1ai|mail)$/i.test(domain);
}
