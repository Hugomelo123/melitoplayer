// Páginas sem língua (a raiz e as ligações curtas como /listas/ ou /ativar/?code=…): abre a mesma página na língua
// do visitante — a última que escolheu no site, senão a do browser, senão inglês — sem perder ?… nem #….
(function () {
  var routes;
  try { routes = JSON.parse(document.getElementById("routes").textContent); } catch (e) { return; }
  var want = [];
  try { var saved = localStorage.getItem("mp-lang"); if (saved) want.push(saved); } catch (e) { /* sem armazenamento */ }
  var nav = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""];
  for (var i = 0; i < nav.length; i++) want.push(nav[i]);
  var lang = "en";
  for (var j = 0; j < want.length; j++) {
    var c = String(want[j] || "").toLowerCase().slice(0, 2);
    if (routes[c]) { lang = c; break; }
  }
  location.replace(routes[lang] + location.search + location.hash);
})();
