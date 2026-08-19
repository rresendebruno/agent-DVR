const db = require('./db');

// DVRs e paineis personalizados dividem o mesmo espaco de ordenacao (a
// sequencia de navegacao ‹ › do painel mistura os dois), entao um item novo
// precisa vir depois de tudo que ja existe nas duas colecoes.
function nextScreenOrder() {
  const dvrOrders = db.get('dvrs').value().map((d) => d.order || 0);
  const panelOrders = db.get('panels').value().map((p) => p.order || 0);
  const all = [...dvrOrders, ...panelOrders];
  return all.length ? Math.max(...all) + 1 : 0;
}

module.exports = { nextScreenOrder };
