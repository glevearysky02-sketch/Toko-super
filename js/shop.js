const CART_KEY = 'shopsuper_cart', FAV_KEY = 'shopsuper_fav', BUYER_KEY = 'shopsuper_buyer';
const SORTS = ['Terbaru', 'Termurah', 'Termahal'];

let products = [], settings = null, cat = 'Semua', q = '', sortIdx = 0;
let cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
let fav = new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]'));

// ---------- LOAD ----------
async function load() {
  const [p, s] = await Promise.all([
    sb.from('products').select('*').eq('is_active', true).order('created_at', { ascending: false }),
    sb.from('store_settings').select('*').eq('id', 1).single(),
  ]);
  if (p.error) { $('#grid').innerHTML = `<p class="empty">Gagal memuat: ${esc(p.error.message)}</p>`; return; }
  products = p.data;
  settings = s.data;
  $('#brand-name').textContent = settings?.store_name || 'ShopSuper';
  $('#banner-title').textContent = CONFIG.BANNER.title;
  $('#banner-sub').textContent = CONFIG.BANNER.sub;
  $('#banner-cta').textContent = CONFIG.BANNER.cta;
  renderChips();
  renderGrid();
  renderCartBar();
}

// ---------- FILTER / SEARCH / SORT ----------
function visible() {
  const kw = q.toLowerCase();
  const list = products.filter(p =>
    (cat === 'Semua' || p.category === cat) &&
    (!kw || `${p.name} ${p.description} ${p.category}`.toLowerCase().includes(kw)));
  const mode = SORTS[sortIdx];
  if (mode === 'Termurah') list.sort((a, b) => a.price - b.price);
  if (mode === 'Termahal') list.sort((a, b) => b.price - a.price);
  return list;
}

function renderChips() {
  const cats = ['Semua', ...new Set(products.map(p => p.category))];
  $('#chips').innerHTML = cats.map(c =>
    `<button class="chip ${c === cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
}

function renderGrid() {
  const list = visible();
  $('#grid').innerHTML = list.map(p => {
    const out = p.stock <= 0;
    return `
    <article class="card">
      <div class="thumb">
        ${p.image_url ? `<img src="${esc(p.image_url)}" loading="lazy" alt="${esc(p.name)}">` : ''}
        <button class="fav ${fav.has(p.id) ? 'on' : ''}" data-fav="${p.id}" aria-label="Favorit">♥</button>
        <span class="price">${rp(p.price)}</span>
      </div>
      <div class="info">
        <p class="stock ${out ? 'out' : ''}">${out ? 'Stok habis' : `${p.stock} stok tersisa`}</p>
        <h3>${esc(p.name)}</h3>
        <p class="desc">${esc(p.description)}</p>
        <button class="add" data-add="${p.id}" ${out ? 'disabled' : ''}>${out ? 'Habis' : '+ Keranjang'}</button>
      </div>
    </article>`;
  }).join('');
  $('#count').textContent = `${list.length} produk`;
  $('#empty').hidden = list.length > 0;
}

$('#chips').addEventListener('click', e => {
  const b = e.target.closest('[data-cat]'); if (!b) return;
  cat = b.dataset.cat; renderChips(); renderGrid();
});
$('#grid').addEventListener('click', e => {
  const f = e.target.closest('[data-fav]'), a = e.target.closest('[data-add]');
  if (f) {
    const id = f.dataset.fav;
    fav.has(id) ? fav.delete(id) : fav.add(id);
    localStorage.setItem(FAV_KEY, JSON.stringify([...fav]));
    renderGrid();
  }
  if (a) addToCart(a.dataset.add);
});
$('#q').addEventListener('input', e => { q = e.target.value.trim(); renderGrid(); });
$('#sort').addEventListener('click', e => {
  sortIdx = (sortIdx + 1) % SORTS.length;
  e.currentTarget.textContent = SORTS[sortIdx];
  renderGrid();
});
$('#banner-cta').addEventListener('click', () => $('#grid').scrollIntoView({ behavior: 'smooth' }));

// ---------- CART ----------
const cartCount = () => cart.reduce((a, i) => a + i.qty, 0);
const cartTotal = () => cart.reduce((a, i) => a + i.price * i.qty, 0);

function saveCart() {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  renderCartBar();
}

function addToCart(id) {
  const p = products.find(x => x.id === id); if (!p) return;
  const item = cart.find(x => x.id === id);
  if ((item ? item.qty : 0) + 1 > p.stock) return toast('Stok tidak cukup');
  if (item) item.qty++;
  else cart.push({ id: p.id, name: p.name, price: p.price, image_url: p.image_url, qty: 1 });
  saveCart();
  toast('Ditambahkan ke keranjang');
}

function changeQty(id, d) {
  const item = cart.find(x => x.id === id); if (!item) return;
  const p = products.find(x => x.id === id);
  if (d > 0 && p && item.qty + 1 > p.stock) return toast('Stok tidak cukup');
  item.qty += d;
  cart = cart.filter(x => x.qty > 0);
  saveCart();
  renderCartSheet();
}

function renderCartBar() {
  const n = cartCount();
  $('#cartbar').hidden = n === 0;
  $('#cart-n').textContent = n;
  $('#cart-sum').textContent = rp(cartTotal());
  $('#badge-top').textContent = n;
}

function renderCartSheet() {
  $('#cart-items').innerHTML = cart.length ? cart.map(i => `
    <div class="row">
      <img src="${esc(i.image_url || '')}" alt="">
      <div class="grow"><b>${esc(i.name)}</b><small>${rp(i.price)}</small></div>
      <div class="qty">
        <button data-dec="${i.id}">−</button><span>${i.qty}</span><button data-inc="${i.id}">+</button>
      </div>
    </div>`).join('') : '<p class="empty">Keranjang kosong</p>';
  $('#cart-total').textContent = rp(cartTotal());
}

function openCart() {
  renderCartSheet();
  const b = JSON.parse(localStorage.getItem(BUYER_KEY) || '{}');
  if (!$('#f-name').value) $('#f-name').value = b.name || '';
  if (!$('#f-addr').value) $('#f-addr').value = b.addr || '';
  if (!$('#f-notes').value) $('#f-notes').value = b.notes || '';
  $('#sheet').hidden = false;
  document.body.classList.add('lock');
}

function closeCart() {
  $('#sheet').hidden = true;
  document.body.classList.remove('lock');
}

$('#cart-items').addEventListener('click', e => {
  const d = e.target.closest('[data-dec],[data-inc]'); if (!d) return;
  if (d.dataset.inc) changeQty(d.dataset.inc, 1);
  else changeQty(d.dataset.dec, -1);
});
$('#sheet').addEventListener('click', e => { if (e.target.closest('[data-close]')) closeCart(); });
$('#btn-cart-top').addEventListener('click', openCart);
$('#cartbar').addEventListener('click', openCart);

// ---------- CHECKOUT ----------
$('#checkout').addEventListener('submit', e => {
  e.preventDefault();
  if (!cart.length) return toast('Keranjang kosong');
  if (!settings) return toast('Toko belum siap, coba lagi');

  const name = $('#f-name').value.trim();
  const address = $('#f-addr').value.trim();
  const notes = $('#f-notes').value.trim();
  localStorage.setItem(BUYER_KEY, JSON.stringify({ name, addr: address, notes }));

  const total = cartTotal();
  const items = cart.map((i, n) => `${n + 1}. ${i.name} x${i.qty} = ${rp(i.price * i.qty)}`).join('\n');
  const msg = fillTpl(settings.wa_message_template, {
    store: settings.store_name, items, total: rp(total), name, address, notes: notes || '-',
  });

  // window.open harus sinkron dengan klik, jangan setelah await
  window.open(`https://wa.me/${settings.owner_whatsapp}?text=${encodeURIComponent(msg)}`, '_blank');

  // rekap ke tabel orders, tidak memblokir pembeli
  sb.from('orders').insert({
    customer_name: name,
    customer_address: address,
    notes,
    items: cart.map(i => ({ id: i.id, name: i.name, price: i.price, qty: i.qty })),
    total_price: total,
    status: 'Pending',
  }).then(({ error }) => { if (error) console.warn('rekap order gagal:', error.message); });

  toast('Pesanan dibuka di WhatsApp');
  closeCart();
});

// ---------- BOTTOM NAV (mobile) ----------
document.querySelector('.bnav').addEventListener('click', e => {
  const b = e.target.closest('[data-nav]'); if (!b) return;
  const a = b.dataset.nav;
  if (a === 'home') scrollTo({ top: 0, behavior: 'smooth' });
  if (a === 'search') $('#q').focus();
  if (a === 'cart') openCart();
  if (a === 'admin') location.href = 'admin/';
});

load();
