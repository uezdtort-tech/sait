const res = await fetch("https://oauth.yandex.ru/token", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: "grant_type=test"
});
console.log("Yandex token endpoint status:", res.status);
console.log("Yandex token endpoint ok:", res.ok);
