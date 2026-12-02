const BUCKET = CONFIG.BUCKET;
let rows = [];
let editingId = null;

// ---------- AUTH ----------
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (session) await enter();
  else show('login');
}

async function enter() {
  const { data: { user } } = await sb.auth.getUser();
  const { data } = await sb.from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (!data) {
    await sb.auth.signOut();
    show('login');
    return toast('Akun ini bukan admin');
  }
  show('dash');
  tab('products');
}

function show(v) {
  $('#login').hidden = v !== 'login';
  $('#dash').hidden = v !== 'dash';
}

$('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const { error } = await sb.auth.signInWithPassword({
    email: $('#l-email').value.trim(),
    password: $('#l-pass').value,
  });
  if (error) return toast(error.message);
  await enter();
});

$('#logout').addEventListener('click', async () => {
  await sb.auth.signOut();
  show('login');
});

// ---------- TABS ----------
function tab(name) {
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll('.panel').forEach(p => { p.hidden = p.id !== 'p-' + name; });
  if (name === 'products') loadProducts();
  if (name === 'orders') loadOrders();
  if (name === 'settings') loadSettings();
}

document.querySelector('.tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  if (b.dataset.tab === 'add') resetForm();
  tab(b.dataset.tab);
});

// ---------- PRODUK: LIST ----------
async function loadProducts() {
  const { data, error } = await sb.from('products').select('*').order('created_at', { ascending: false });
  if (error) return toast(error.message);
  rows = data;
  $('#cats').innerHTML = [...new Set(rows.map(p => p.category))].map(c => `<option value="${esc(c)}">`).join('');
  $('#p-table').innerHTML = rows.map(p => `
    <tr>
      <td><img class="mini" src="${esc(p.image_url || '')}" alt=""></td>
      <td><b>${esc(p.name)}</b><br><small>${esc(p.category)}</small></td>
      <td><input class="num" type="number" min="0" value="${p.price}" data-f="price" data-id="${p.id}"></td>
      <td><input class="num" type="number" min="0" value="${p.stock}" data-f="stock" data-id="${p.id}"></td>
      <td><button class="tg ${p.is_active ? 'on' : ''}" data-toggle="${p.id}" data-val="${p.is_active}">${p.is_active ? 'Aktif' : 'Nonaktif'}</button></td>
      <td class="acts"><button data-edit="${p.id}">Edit</button><button class="danger" data-del="${p.id}">Hapus</button></td>
    </tr>`).join('') || '<tr><td colspan="6" class="empty">Belum ada produk</td></tr>';
}

$('#p-table').addEventListener('change', async e => {
  const el = e.target;
  if (!el.dataset.f) return;
  const val = Number(el.value);
  if (Number.isNaN(val) || val < 0) return toast('Angka tidak valid');
  const { error } = await sb.from('products').update({ [el.dataset.f]: val }).eq('id', el.dataset.id);
  error ? toast(error.message) : toast('Tersimpan');
});

$('#p-table').addEventListener('click', async e => {
  const t = e.target;
  if (t.dataset.toggle) {
    const next = t.dataset.val !== 'true';
    const { error } = await sb.from('products').update({ is_active: next }).eq('id', t.dataset.toggle);
    if (error) return toast(error.message);
    return loadProducts();
  }
  if (t.dataset.edit) return startEdit(t.dataset.edit);
  if (t.dataset.del) return removeProduct(t.dataset.del);
});

// ---------- PRODUK: TAMBAH / EDIT ----------
function startEdit(id) {
  const p = rows.find(x => x.id === id); if (!p) return;
  editingId = id;
  $('#pf-title').textContent = 'Edit produk';
  $('#pf-name').value = p.name;
  $('#pf-cat').value = p.category;
  $('#pf-price').value = p.price;
  $('#pf-stock').value = p.stock;
  $('#pf-desc').value = p.description || '';
  $('#pf-active').checked = p.is_active;
  $('#pf-img').value = p.image_url || '';
  setPreview(p.image_url);
  tab('add');
}

function setPreview(url) {
  url ? $('#pf-prev').src = url : $('#pf-prev').removeAttribute('src');
}

function resetForm() {
  editingId = null;
  $('#pf').reset();
  $('#pf-img').value = '';
  $('#pf-active').checked = true;
  setPreview(null);
  $('#pf-title').textContent = 'Tambah produk baru';
}

$('#pf-file').addEventListener('change', e => {
  const f = e.target.files[0];
  if (f) $('#pf-prev').src = URL.createObjectURL(f);
});
$('#pf-cancel').addEventListener('click', () => { resetForm(); tab('products'); });

// hapus file lama dari storage, path = bagian setelah /product-images/
async function removeImage(url) {
  const path = url?.split(`/${BUCKET}/`)[1];
  if (path) await sb.storage.from(BUCKET).remove([decodeURIComponent(path)]);
}

$('#pf').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#pf-save');
  btn.disabled = true;
  try {
    let image_url = $('#pf-img').value || null;
    const file = $('#pf-file').files[0];

    if (file) {
      const blob = await toWebp(file);
      const path = `${crypto.randomUUID()}.webp`;
      const { error: upErr } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/webp' });
      if (upErr) throw upErr;
      image_url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      if (editingId && $('#pf-img').value) await removeImage($('#pf-img').value);
    }

    const row = {
      name: $('#pf-name').value.trim(),
      category: $('#pf-cat').value.trim() || 'Lainnya',
      price: Number($('#pf-price').value),
      stock: Number($('#pf-stock').value),
      description: $('#pf-desc').value.trim(),
      is_active: $('#pf-active').checked,
      image_url,
    };

    const res = editingId
      ? await sb.from('products').update(row).eq('id', editingId)
      : await sb.from('products').insert(row);
    if (res.error) throw res.error;

    toast('Produk tersimpan');
    resetForm();
    tab('products');
  } catch (err) {
    toast(err.message || 'Gagal menyimpan');
  } finally {
    btn.disabled = false;
  }
});

async function removeProduct(id) {
  const p = rows.find(x => x.id === id);
  if (!p || !confirm(`Hapus "${p.name}"?`)) return;
  const { error } = await sb.from('products').delete().eq('id', id);
  if (error) return toast(error.message);
  if (p.image_url) await removeImage(p.image_url);
  toast('Produk dihapus');
  loadProducts();
}

// ---------- PESANAN ----------
async function loadOrders() {
  const { data, error } = await sb.from('orders').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) return toast(error.message);
  const statuses = ['Pending', 'Diproses', 'Selesai', 'Batal'];
  $('#o-list').innerHTML = data.map(o => `
    <div class="order">
      <div><b>${esc(o.customer_name)}</b> <small>${new Date(o.created_at).toLocaleString('id-ID')}</small></div>
      <small>${esc(o.customer_address)}</small>
      <small>${(o.items || []).map(i => `${esc(i.name)} x${i.qty}`).join(', ')}</small>
      ${o.notes ? `<small>Catatan: ${esc(o.notes)}</small>` : ''}
      <div class="row2">
        <b>${rp(o.total_price)}</b>
        <select data-status="${o.id}">
          ${statuses.map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
    </div>`).join('') || '<p class="empty">Belum ada pesanan</p>';
}

$('#o-list').addEventListener('change', async e => {
  const id = e.target.dataset.status; if (!id) return;
  const { error } = await sb.from('orders').update({ status: e.target.value }).eq('id', id);
  error ? toast(error.message) : toast('Status diubah');
});

// ---------- PENGATURAN ----------
async function loadSettings() {
  const { data } = await sb.from('store_settings').select('*').eq('id', 1).single();
  if (!data) return;
  $('#s-name').value = data.store_name || '';
  $('#s-wa').value = data.owner_whatsapp || '';
  $('#s-tpl').value = data.wa_message_template || '';
}

$('#s-form').addEventListener('submit', async e => {
  e.preventDefault();
  const { error } = await sb.from('store_settings').update({
    store_name: $('#s-name').value.trim(),
    owner_whatsapp: $('#s-wa').value.replace(/\D/g, ''),
    wa_message_template: $('#s-tpl').value,
  }).eq('id', 1);
  error ? toast(error.message) : toast('Pengaturan disimpan');
});

boot();
