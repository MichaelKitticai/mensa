import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft, Check, CircleUserRound,
  CreditCard, Flame, Heart, House, Leaf, MapPin, Minus, Moon, Plus, Search,
  ShoppingBag, Soup, Sun, Trash2, Utensils, UserRound, Wallet, X
} from 'lucide-react';
import {
  callFunction, fetchMenu, fetchMyOrders, fetchOrder,
  getAuthProfile, sendVerificationEmail, signInExistingWithMagicLink, subscribeAuthChanges, syncProfileEmail
} from './supabase';
import './styles.css';

// Menu is fetched live from Supabase (see fetchMenu in supabase.js) rather
// than hardcoded, so it stays in sync with the real menu_items catalog —
// including legacy_id, the bridge create-order-v2 uses to resolve real UUIDs.

const CATEGORY_ORDER = ['mains', 'sides', 'drinks', 'extras'];
const categoryLabels = {
  mains: 'Mains',
  sides: 'Sides & Snacks',
  drinks: 'Drinks',
  extras: 'Fruits & Extras'
};

const money = n => `KES ${Number(n || 0).toLocaleString()}`;

function getMealWindow() {
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 11) return { name: 'Breakfast', until: '11:00 AM' };
  if (hour >= 11 && hour < 16) return { name: 'Lunch', until: '4:00 PM' };
  return { name: 'Dinner', until: '10:00 PM' };
}

// Suggests a few combos (main + side + extra, falling back to pairs for
// small budgets) that fit within the given budget, sorted to prefer more
// items and better budget utilization. Capped at 6 suggestions.
function generateCombos(items, budget) {
  const mains = items.filter(i => i.cat === 'mains');
  const sides = items.filter(i => i.cat === 'sides');
  const extras = items.filter(i => i.cat === 'drinks' || i.cat === 'extras');

  const combos = [];

  for (const main of mains) {
    for (const side of sides) {
      for (const extra of extras) {
        const total = main.price + side.price + extra.price;
        if (total <= budget) combos.push({ items: [main, side, extra], total });
      }
    }
  }
  for (const main of mains) {
    for (const side of sides) {
      const total = main.price + side.price;
      if (total <= budget) combos.push({ items: [main, side], total });
    }
    for (const extra of extras) {
      const total = main.price + extra.price;
      if (total <= budget) combos.push({ items: [main, extra], total });
    }
  }

  combos.sort((a, b) => (b.items.length - a.items.length) || (b.total - a.total));

  const seen = new Set();
  const unique = [];
  for (const combo of combos) {
    const key = combo.items.map(i => i.id).sort((a, b) => a - b).join('-');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(combo);
    if (unique.length >= 6) break;
  }
  return unique;
}

function DietaryIcon({ kind }) {
  if (kind === 'halal') return <Moon width={10} height={10} strokeWidth={2.5} />;
  if (kind === 'spicy') return <Flame width={10} height={10} strokeWidth={3} />;
  return <Leaf width={10} height={10} strokeWidth={3} />;
}

// Falls back to a placeholder icon when an item has no image_url — the
// buffet component items don't have verified photo URLs yet.
function FoodImage({ item, iconSize = 32 }) {
  const [failed, setFailed] = useState(false);
  if (!item.img || failed) {
    return <Utensils width={iconSize} height={iconSize} strokeWidth={1.5} color="var(--primary)" style={{ opacity: 0.45 }} />;
  }
  return <img src={item.img} alt={item.name} loading="lazy" onError={() => setFailed(true)} />;
}

function Top({ title, back }) {
  return (
    <div className="checkout-header">
      <button className="back-btn" onClick={back} aria-label="Back">
        <ArrowLeft width={20} height={20} strokeWidth={2.5} />
      </button>
      <h1>{title}</h1>
    </div>
  );
}

function OrdersIcon({ width = 22, height = 22, strokeWidth = 1.71429 }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox="0 0 24 24" fill="none">
      <path d="M3.84375 3.84961V6.52818" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M11.6641 3.84961V6.52818" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7.75781 1.85547V4.53404" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="21.3645" cy="7.8899" r="1.63795" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
      <path d="M18.5818 14.8745L18.9451 15.0336C21.4807 16.2355 22.1827 17.7867 22.1827 19.921V20.4298C22.1827 21.3766 21.4152 22.1441 20.4684 22.1441H2.80774C2.24784 22.1441 1.72024 21.8691 1.50581 21.3519C1.03004 20.2044 0.478611 17.9 1.91372 15.0337C3.98749 10.8919 9.09152 9.98228 12.3594 11.6973L12.515 11.7757" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17.4161 17.1535C19.0058 15.4075 19.0884 12.8938 17.6004 11.539C16.1125 10.1842 13.6175 10.5014 12.0277 12.2474C10.5845 13.8324 10.3834 16.0502 11.4719 17.4592C11.5824 17.6023 11.7062 17.737 11.8434 17.8619" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
      <path d="M20.2422 9.08008L17.6969 11.6253" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const NAV_ITEMS = [
  { key: 'home', label: 'Home', icon: House },
  { key: 'orders', label: 'Orders', icon: OrdersIcon },
  { key: 'budget', label: 'Budget', icon: Wallet },
  { key: 'saved', label: 'Saved', icon: Heart },
  { key: 'profile', label: 'Profile', icon: UserRound }
];

function BottomNav({ active, onNavigate }) {
  return (
    <div className="bottom-nav">
      {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
        const isActive = active === key;
        return (
          <button
            key={key}
            className={`nav-item${isActive ? ' active' : ''}`}
            onClick={() => onNavigate(key)}
          >
            <span className="nav-item-content">
              <Icon width={20} height={20} strokeWidth={isActive ? 2 : 1.71429} />
              <span className="nav-item-label">{label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ComingSoon({ title, icon: Icon }) {
  return (
    <div className="coming-soon">
      <Icon width={40} height={40} strokeWidth={1.5} color="var(--text-tertiary)" />
      <h2>{title}</h2>
      <p>Coming soon.</p>
    </div>
  );
}

function App() {
  const [menu, setMenu] = useState([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [menuError, setMenuError] = useState('');
  const [screen, setScreen] = useState('menu');
  const [cart, setCart] = useState({});
  const [modalItem, setModalItem] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalQty, setModalQty] = useState(1);
  const [cartSheetOpen, setCartSheetOpen] = useState(false);
  const [cat, setCat] = useState('all');
  const [servingView, setServingView] = useState('prepared');
  const [q, setQ] = useState('');
  const [budgetInput, setBudgetInput] = useState('');
  const [budgetView, setBudgetView] = useState('combo');
  const [authProfile, setAuthProfile] = useState({ verified: false, email: '', name: '' });
  const [verifyModal, setVerifyModal] = useState(null); // { kind: 'save', id } | { kind: 'combo', combo } | { kind: 'notify' }
  const [notifyOnReady, setNotifyOnReady] = useState(false);
  const [verifyStage, setVerifyStage] = useState('form'); // 'form' | 'sent'
  const [verifyForm, setVerifyForm] = useState({ name: '', email: '' });
  const [verifySending, setVerifySending] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [filters, setFilters] = useState({
    halal: false,
    spicy: false,
    veg: false
  });
  const [profile, setProfile] = useState({
    name: '',
    studentId: '',
    phone: '',
    email: '',
    dietary: 'standard'
  });
  const [profileError, setProfileError] = useState('');
  const [order, setOrder] = useState(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [myOrders, setMyOrders] = useState([]);
  const [myOrdersLoading, setMyOrdersLoading] = useState(false);
  const [myOrdersError, setMyOrdersError] = useState('');
  const [savedIds, setSavedIds] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('mensa_saved_items') || '[]');
      return new Set(stored);
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    localStorage.setItem('mensa_saved_items', JSON.stringify([...savedIds]));
  }, [savedIds]);

  const toggleSaved = id =>
    setSavedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  useEffect(() => {
    let cancelled = false;

    getAuthProfile()
      .then(p => { if (!cancelled && p) setAuthProfile(p); })
      .catch(() => {});

    const unsubscribe = subscribeAuthChanges((event, session) => {
      if (session?.user) {
        setAuthProfile({
          verified: Boolean(session.user.email_confirmed_at),
          email: session.user.email || '',
          name: session.user.user_metadata?.full_name || ''
        });
      }
    });

    return () => { cancelled = true; unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!authProfile.verified || !authProfile.email) return;
    syncProfileEmail(authProfile.email).catch(() => {});
  }, [authProfile.verified, authProfile.email]);

  const closeVerifyModal = () => {
    setVerifyModal(null);
    setVerifyStage('form');
    setVerifyForm({ name: '', email: '' });
    setVerifyError('');
  };

  useEffect(() => {
    if (!authProfile.verified || !verifyModal) return;
    const pending = verifyModal;
    closeVerifyModal();
    if (pending.kind === 'save') toggleSaved(pending.id);
    if (pending.kind === 'combo') runOrderCombo(pending.combo);
    if (pending.kind === 'notify') setNotifyOnReady(true);
  }, [authProfile.verified]);

  useEffect(() => {
    if (!verifyModal || verifyStage !== 'sent') return;
    const recheck = () => {
      getAuthProfile().then(p => { if (p) setAuthProfile(p); }).catch(() => {});
    };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    return () => {
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('focus', recheck);
    };
  }, [verifyModal, verifyStage]);

  const requestSaved = id => {
    if (authProfile.verified) { toggleSaved(id); return; }
    setVerifyModal({ kind: 'save', id });
  };

  const runOrderCombo = combo => {
    combo.items.forEach(i => change(i.id, 1));
    setCartSheetOpen(true);
  };

  const requestOrderCombo = combo => {
    if (authProfile.verified) { runOrderCombo(combo); return; }
    setVerifyModal({ kind: 'combo', combo });
  };

  const requestNotifyToggle = () => {
    if (notifyOnReady) { setNotifyOnReady(false); return; }
    if (authProfile.verified) { setNotifyOnReady(true); return; }
    setVerifyModal({ kind: 'notify' });
  };

  const submitVerification = async () => {
    const name = verifyForm.name.trim();
    const email = verifyForm.email.trim();

    if (!name || !email) {
      setVerifyError('Please enter your name and email.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setVerifyError('Enter a valid email address.');
      return;
    }

    setVerifySending(true);
    setVerifyError('');
    try {
      await sendVerificationEmail({ name, email });
      setVerifyStage('sent');
    } catch (error) {
      const alreadyRegistered = error?.code === 'email_exists' ||
        /already.*registered/i.test(error?.message || '');

      if (alreadyRegistered) {
        try {
          await signInExistingWithMagicLink(email);
          setVerifyStage('sent');
        } catch (signInError) {
          console.error('Sign-in link failed:', signInError);
          setVerifyError(signInError?.message || 'Could not send a sign-in link. Please try again.');
        }
      } else {
        console.error('Verification email failed:', error);
        setVerifyError(error?.message || 'Could not send verification email. Please try again.');
      }
    } finally {
      setVerifySending(false);
    }
  };

  useEffect(() => {
    if (screen !== 'orders') return;
    let cancelled = false;
    setMyOrdersLoading(true);
    setMyOrdersError('');

    fetchMyOrders()
      .then(data => {
        if (!cancelled) setMyOrders(data);
      })
      .catch(error => {
        console.error('Failed to load orders:', error);
        if (!cancelled) setMyOrdersError("We couldn't load your orders. Please try again.");
      })
      .finally(() => {
        if (!cancelled) setMyOrdersLoading(false);
      });

    return () => { cancelled = true; };
  }, [screen]);

  useEffect(() => {
    let cancelled = false;

    fetchMenu()
      .then(data => {
        if (!cancelled) setMenu(data);
      })
      .catch(error => {
        console.error('Failed to load menu:', error);
        if (!cancelled) setMenuError("We couldn't load today's menu. Please refresh the page.");
      })
      .finally(() => {
        if (!cancelled) setMenuLoading(false);
      });

    return () => { cancelled = true; };
  }, []);

  const items = useMemo(
    () =>
      menu.filter(
        i =>
          (cat === 'all' || i.cat === cat) &&
          (!filters.halal || i.halal) &&
          (!filters.spicy || i.spicy) &&
          (!filters.veg || i.veg) &&
          (!q || i.name.toLowerCase().includes(q.toLowerCase()))
      ),
    [menu, cat, q, filters]
  );

  const preparedItems = useMemo(() => items.filter(i => i.servingStyle !== 'component'), [items]);
  const componentItems = useMemo(() => items.filter(i => i.servingStyle === 'component'), [items]);

  const totals = useMemo(
    () =>
      Object.entries(cart).reduce(
        (a, [id, n]) => {
          const i = menu.find(x => x.id === +id);
          return i
            ? { count: a.count + n, subtotal: a.subtotal + i.price * n }
            : a;
        },
        { count: 0, subtotal: 0 }
      ),
    [cart, menu]
  );

  const change = (id, d) =>
    setCart(c => {
      const item = menu.find(x => x.id === id);
      if (!item || item.soldOut) return c;
      const next = { ...c };
      const value = (next[id] || 0) + d;

      if (value <= 0) delete next[id];
      else next[id] = value;

      return next;
    });

  const openModal = item => {
    setModalItem(item);
    setModalQty(Math.max(1, cart[item.id] || 1));
    setModalOpen(true);
  };

  const closeModal = () => setModalOpen(false);

  const addModalItemToCart = () => {
    if (!modalItem || modalItem.soldOut) return;
    setCart(c => ({ ...c, [modalItem.id]: modalQty }));
    closeModal();
  };

  const createOrder = async () => {
    if (!profile.name.trim() || !profile.phone.trim()) {
      setOrderError('Please enter your full name and M-Pesa phone number.');
      return;
    }

    if (profile.phone.trim().replace(/\D/g, '').length < 9) {
      setOrderError('Please enter a valid M-Pesa phone number.');
      return;
    }

    if (Object.keys(cart).length === 0) {
      setOrderError('Your cart is empty.');
      return;
    }

    setCreatingOrder(true);
    setOrderError('');

    try {
      const result = await callFunction('create-order-v2', {
        customer_name: profile.name.trim(),
        student_id: profile.studentId.trim() || null,
        phone_number: profile.phone.trim(),
        email: profile.email.trim() || null,
        fulfilment_type: 'pickup',
        pickup_location: 'Dining Hall Counter',
        items: Object.entries(cart).map(([id, quantity]) => ({
          menu_item_id: Number(id),
          quantity: Number(quantity)
        })),
        notify_on_ready: notifyOnReady && authProfile.verified
      });

      setOrder({ ...result, id: result.order_id });
      setScreen('payment');
    } catch (error) {
      console.error('Order creation failed:', error);
      setOrderError(
        error?.message || 'We could not create your order. Please try again.'
      );
    } finally {
      setCreatingOrder(false);
    }
  };

  const saveProfile = () => {
    if (!profile.name.trim() || !profile.phone.trim()) {
      setProfileError('Please enter at least your full name and phone number.');
      return;
    }
    setProfileError('');
    setFilters(f => ({ ...f, halal: profile.dietary === 'halal' ? true : f.halal }));
    setScreen('menu');
  };

  const navigate = key => {
    const screenForKey = { home: 'menu', orders: 'orders', budget: 'budget', saved: 'saved', profile: 'profile' };
    setScreen(screenForKey[key] || 'menu');
  };
  const activeNav = screen === 'menu' ? 'home' : screen;

  if (screen === 'checkout') {
    return (
      <div className="app" key={screen}>
        <Checkout
          cart={cart}
          menu={menu}
          totals={totals}
          p={profile}
          setP={setProfile}
          back={() => setScreen('menu')}
          pay={createOrder}
          loading={creatingOrder}
          error={orderError}
          notifyOnReady={notifyOnReady}
          onToggleNotify={requestNotifyToggle}
          notifyVerified={authProfile.verified}
        />

        <VerifyModal
          open={Boolean(verifyModal)}
          stage={verifyStage}
          form={verifyForm}
          setForm={setVerifyForm}
          error={verifyError}
          sending={verifySending}
          onSubmit={submitVerification}
          onClose={closeVerifyModal}
        />
      </div>
    );
  }

  if (screen === 'payment') {
    return (
      <div className="app" key={screen}>
        <Payment
          phone={profile.phone}
          total={order?.total_amount ?? totals.subtotal}
          order={order}
          back={() => setScreen('checkout')}
          onConfirmed={confirmedOrder => {
            setOrder(confirmedOrder);
            setScreen('ticket');
          }}
        />
      </div>
    );
  }

  if (screen === 'ticket') {
    return (
      <div className="app" key={screen}>
        <Ticket
          order={order}
          cart={cart}
          menu={menu}
          totals={totals}
          done={() => {
            setCart({});
            setOrder(null);
            setScreen('menu');
          }}
        />
      </div>
    );
  }

  if (screen === 'profile') {
    return (
      <div className="app" key={screen}>
        <Profile
          p={profile}
          setP={setProfile}
          back={() => setScreen('menu')}
          save={saveProfile}
          error={profileError}
        />
        <BottomNav active={activeNav} onNavigate={navigate} />
      </div>
    );
  }

  if (screen === 'orders') {
    return (
      <div className="app" key={screen}>
        <div className="page-screen">
          <div className="header">
            <div className="header-top">
              <div className="header-location">
                <Soup width={18} height={18} strokeWidth={2.5} />
                Your Orders
              </div>
            </div>
          </div>

          <div className="orders-content">
            {myOrdersLoading && (
              <div className="empty-menu">
                <p>Loading your orders...</p>
              </div>
            )}

            {!myOrdersLoading && myOrdersError && (
              <div className="empty-menu">
                <p>{myOrdersError}</p>
              </div>
            )}

            {!myOrdersLoading && !myOrdersError && myOrders.length === 0 && (
              <div className="empty-menu">
                <p>You haven't ordered anything yet.</p>
              </div>
            )}

            {!myOrdersLoading && !myOrdersError && myOrders.map(o => (
              <OrderCard key={o.id} order={o} />
            ))}
          </div>
        </div>

        <BottomNav active={activeNav} onNavigate={navigate} />
      </div>
    );
  }

  if (screen === 'saved') {
    const savedItems = menu.filter(i => savedIds.has(i.id));

    return (
      <div className="app" key={screen}>
        <div className="page-screen">
          <div className="header">
            <div className="header-top">
              <div className="header-location">
                <Heart width={18} height={18} strokeWidth={2.5} />
                Saved
              </div>
            </div>
            <p className="budget-hint">Your favorite dishes, ready to add to cart anytime.</p>
          </div>

          <div className="menu-content">
            {savedItems.length === 0 ? (
              <div className="empty-menu">
                <p>Tap the heart on any food item to save it here for later.</p>
              </div>
            ) : (
              <div className="menu-section">
                {savedItems.map(i => (
                  <Food key={i.id} i={i} n={cart[i.id] || 0} change={change} open={() => openModal(i)} toggleSaved={requestSaved} saved />
                ))}
              </div>
            )}
          </div>

          <div className={`cart-bar${totals.count > 0 ? ' visible' : ''}`}>
            <button className="cart-btn" onClick={() => setCartSheetOpen(true)}>
              <span className="cart-btn-left">
                <ShoppingBag width={20} height={20} strokeWidth={2} />
                <span className="cart-btn-count">
                  {totals.count} {totals.count === 1 ? 'item' : 'items'}
                </span>
              </span>
              <span className="cart-btn-price">{money(totals.subtotal)}</span>
            </button>
          </div>
        </div>

        <CartSheet
          open={cartSheetOpen}
          cart={cart}
          menu={menu}
          totals={totals}
          change={change}
          close={() => setCartSheetOpen(false)}
          checkout={() => {
            setCartSheetOpen(false);
            setScreen('checkout');
          }}
        />

        <FoodModal
          open={modalOpen}
          item={modalItem}
          qty={modalQty}
          setQty={setModalQty}
          close={closeModal}
          add={addModalItemToCart}
          saved={modalItem ? savedIds.has(modalItem.id) : false}
          toggleSaved={requestSaved}
        />

        <VerifyModal
          open={Boolean(verifyModal)}
          stage={verifyStage}
          form={verifyForm}
          setForm={setVerifyForm}
          error={verifyError}
          sending={verifySending}
          onSubmit={submitVerification}
          onClose={closeVerifyModal}
        />

        <BottomNav active={activeNav} onNavigate={navigate} />
      </div>
    );
  }

  if (screen === 'budget') {
    const budgetValue = Number(budgetInput);
    const hasBudget = budgetInput.trim() !== '' && budgetValue > 0;
    const availableItems = menu.filter(i => !i.soldOut);
    const withinBudget = hasBudget
      ? availableItems.filter(i => i.price <= budgetValue).sort((a, b) => a.price - b.price)
      : [];
    const stretchMax = budgetValue * 1.4;
    const stretchItems = hasBudget
      ? availableItems.filter(i => i.price > budgetValue && i.price <= stretchMax).sort((a, b) => a.price - b.price)
      : [];
    const combos = hasBudget ? generateCombos(availableItems, budgetValue) : [];

    return (
      <div className="app" key={screen}>
        <div className="page-screen">
          <div className="header">
            <div className="header-top">
              <div className="header-location">
                <Wallet width={18} height={18} strokeWidth={2.5} />
                Budget Finder
              </div>
              <button className="icon-btn" aria-label="Account" onClick={() => setScreen('profile')}>
                <CircleUserRound width={20} height={20} strokeWidth={2} />
              </button>
            </div>

            <p className="budget-hint">We'll show what fits your budget, then a few things worth stretching for.</p>

            <div className="budget-input-row">
              <span className="budget-input-prefix">KES</span>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                className="budget-input"
                placeholder="e.g. 200"
                value={budgetInput}
                onChange={e => setBudgetInput(e.target.value)}
              />
            </div>
          </div>

          {hasBudget && (
            <div className="serving-toggle">
              <button
                className={`serving-toggle-btn${budgetView === 'combo' ? ' active' : ''}`}
                onClick={() => setBudgetView('combo')}
              >
                {budgetView === 'combo' && <Check width={14} height={14} strokeWidth={3} />}
                Meal Combo
              </button>
              <button
                className={`serving-toggle-btn${budgetView === 'singles' ? ' active' : ''}`}
                onClick={() => setBudgetView('singles')}
              >
                {budgetView === 'singles' && <Check width={14} height={14} strokeWidth={3} />}
                Singles
              </button>
            </div>
          )}

          <div className="menu-content">
            {!hasBudget && (
              <div className="empty-menu">
                <p>Enter your budget above to see what you can order.</p>
              </div>
            )}

            {hasBudget && budgetView === 'combo' && (
              combos.length === 0 ? (
                <div className="empty-menu">
                  <p>No combos fit that budget yet — try raising it a little, or check Singles instead.</p>
                </div>
              ) : (
                <div className="combo-list">
                  {combos.map((combo, idx) => (
                    <ComboCard key={idx} combo={combo} onOrder={() => requestOrderCombo(combo)} />
                  ))}
                </div>
              )
            )}

            {hasBudget && budgetView === 'singles' && withinBudget.length === 0 && stretchItems.length === 0 && (
              <div className="empty-menu">
                <p>Nothing fits that budget right now.</p>
              </div>
            )}

            {hasBudget && budgetView === 'singles' && withinBudget.length > 0 && (
              <>
                <div className="section-header">
                  <h2 className="section-title">Within {money(budgetValue)}</h2>
                  <span className="section-count">{withinBudget.length} items</span>
                </div>
                <div className="menu-section">
                  {withinBudget.map(i => (
                    <Food key={i.id} i={i} n={cart[i.id] || 0} change={change} open={() => openModal(i)} />
                  ))}
                </div>
              </>
            )}

            {hasBudget && budgetView === 'singles' && stretchItems.length > 0 && (
              <>
                <div className="section-header">
                  <h2 className="section-title">A little more, worth it</h2>
                  <span className="section-count">{stretchItems.length} items</span>
                </div>
                <div className="menu-section">
                  {stretchItems.map(i => (
                    <Food key={i.id} i={i} n={cart[i.id] || 0} change={change} open={() => openModal(i)} />
                  ))}
                </div>
              </>
            )}
          </div>

          <div className={`cart-bar${totals.count > 0 ? ' visible' : ''}`}>
            <button className="cart-btn" onClick={() => setCartSheetOpen(true)}>
              <span className="cart-btn-left">
                <ShoppingBag width={20} height={20} strokeWidth={2} />
                <span className="cart-btn-count">
                  {totals.count} {totals.count === 1 ? 'item' : 'items'}
                </span>
              </span>
              <span className="cart-btn-price">
                {hasBudget
                  ? (totals.subtotal > budgetValue
                      ? `${money(totals.subtotal - budgetValue)} over`
                      : `${money(budgetValue - totals.subtotal)} left`)
                  : money(totals.subtotal)}
              </span>
            </button>
          </div>
        </div>

        <CartSheet
          open={cartSheetOpen}
          cart={cart}
          menu={menu}
          totals={totals}
          change={change}
          close={() => setCartSheetOpen(false)}
          checkout={() => {
            setCartSheetOpen(false);
            setScreen('checkout');
          }}
          budget={hasBudget ? budgetValue : undefined}
        />

        <FoodModal
          open={modalOpen}
          item={modalItem}
          qty={modalQty}
          setQty={setModalQty}
          close={closeModal}
          add={addModalItemToCart}
          saved={modalItem ? savedIds.has(modalItem.id) : false}
          toggleSaved={requestSaved}
        />

        <VerifyModal
          open={Boolean(verifyModal)}
          stage={verifyStage}
          form={verifyForm}
          setForm={setVerifyForm}
          error={verifyError}
          sending={verifySending}
          onSubmit={submitVerification}
          onClose={closeVerifyModal}
        />

        <BottomNav active={activeNav} onNavigate={navigate} />
      </div>
    );
  }

  const meal = getMealWindow();

  return (
    <div className="app">
      <div className="page-screen">
        <div className="header">
          <div className="header-top">
            <div className="header-location header-brand">
              <span className="brand-mark">M</span>
              Mensa
            </div>

            <div className="header-actions">
              <button
                className="icon-btn"
                aria-label="Account"
                onClick={() => setScreen('profile')}
              >
                <CircleUserRound width={20} height={20} strokeWidth={2} />
              </button>
            </div>
          </div>

          <div className="search-bar">
            <Search width={18} height={18} strokeWidth={2.5} color="var(--text-tertiary)" />
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search today's menu..."
            />
          </div>
        </div>

        <div className="meal-banner">
          <Sun width={18} height={18} strokeWidth={2} />
          <span>{meal.name} Menu &middot; Served until {meal.until}</span>
        </div>

        <div className="categories">
          {[{ key: 'all', label: 'All Items' }, ...CATEGORY_ORDER.map(k => ({ key: k, label: categoryLabels[k] }))].map(c => (
            <button
              key={c.key}
              className={`category-pill${cat === c.key ? ' active' : ''}`}
              onClick={() => setCat(c.key)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="categories" style={{ paddingTop: 14, borderBottom: 'none' }}>
          {[
            ['halal', 'Halal'],
            ['veg', 'Vegan'],
            ['spicy', 'Spicy']
          ].map(([key, label]) => (
            <button
              key={key}
              className={`category-pill filter ${key}${filters[key] ? ' active' : ''}`}
              onClick={() => setFilters(f => ({ ...f, [key]: !f[key] }))}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <DietaryIcon kind={key} />
                {label}
              </span>
            </button>
          ))}
        </div>

        <div className="menu-content">
          {menuLoading && (
            <div className="empty-menu">
              <p>Loading today's menu...</p>
            </div>
          )}

          {!menuLoading && menuError && (
            <div className="empty-menu">
              <p>{menuError}</p>
            </div>
          )}

          {!menuLoading && !menuError && cat === 'all' && (
            <>
              <div className="serving-toggle">
                <button
                  className={`serving-toggle-btn${servingView === 'prepared' ? ' active' : ''}`}
                  onClick={() => setServingView('prepared')}
                >
                  {servingView === 'prepared' && <Check width={14} height={14} strokeWidth={3} />}
                  Prepared Dishes
                </button>
                <button
                  className={`serving-toggle-btn${servingView === 'component' ? ' active' : ''}`}
                  onClick={() => setServingView('component')}
                >
                  {servingView === 'component' && <Check width={14} height={14} strokeWidth={3} />}
                  Build Your Plate
                </button>
              </div>

              {(servingView === 'prepared' ? preparedItems : componentItems).length > 0 ? (
                <div className="menu-section">
                  {(servingView === 'prepared' ? preparedItems : componentItems).map(i => (
                    <Food key={i.id} i={i} n={cart[i.id] || 0} change={change} open={() => openModal(i)} filters={filters} />
                  ))}
                </div>
              ) : (
                <div className="empty-menu">
                  <p>No items match your filters.</p>
                </div>
              )}
            </>
          )}

          {!menuLoading && !menuError && cat !== 'all' && items.length > 0 && (
            <>
              <div className="section-header">
                <h2 className="section-title">{categoryLabels[cat]}</h2>
                <span className="section-count">{items.length} items</span>
              </div>
              <div className="menu-section">
                {items.map(i => (
                  <Food key={i.id} i={i} n={cart[i.id] || 0} change={change} open={() => openModal(i)} filters={filters} />
                ))}
              </div>
            </>
          )}

          {!menuLoading && !menuError && cat !== 'all' && items.length === 0 && (
            <div className="empty-menu">
              <p>No items match your filters.</p>
            </div>
          )}
        </div>

        <div className={`cart-bar${totals.count > 0 ? ' visible' : ''}`}>
          <button
            className="cart-btn"
            onClick={() => setCartSheetOpen(true)}
          >
            <span className="cart-btn-left">
              <ShoppingBag width={20} height={20} strokeWidth={2} />
              <span className="cart-btn-count">
                {totals.count} {totals.count === 1 ? 'item' : 'items'}
              </span>
            </span>
            <span className="cart-btn-price">{money(totals.subtotal)}</span>
          </button>
        </div>
      </div>

      <CartSheet
        open={cartSheetOpen}
        cart={cart}
        menu={menu}
        totals={totals}
        change={change}
        close={() => setCartSheetOpen(false)}
        checkout={() => {
          setCartSheetOpen(false);
          setScreen('checkout');
        }}
      />

      <FoodModal
        open={modalOpen}
        item={modalItem}
        qty={modalQty}
        setQty={setModalQty}
        close={closeModal}
        add={addModalItemToCart}
        saved={modalItem ? savedIds.has(modalItem.id) : false}
        toggleSaved={requestSaved}
      />

      <VerifyModal
        open={Boolean(verifyModal)}
        stage={verifyStage}
        form={verifyForm}
        setForm={setVerifyForm}
        error={verifyError}
        sending={verifySending}
        onSubmit={submitVerification}
        onClose={closeVerifyModal}
      />

      <BottomNav active={activeNav} onNavigate={navigate} />
    </div>
  );
}

const ORDER_STATUS_META = {
  pending_payment: { label: 'Payment pending', tone: 'warning' },
  paid: { label: 'Being prepared', tone: 'warning' },
  ready: { label: 'Ready for pickup', tone: 'success' },
  served: { label: 'Picked up', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
  expired: { label: 'Expired', tone: 'danger' }
};

function ComboCard({ combo, onOrder }) {
  return (
    <div className="combo-card">
      <div className="combo-card-items">
        {combo.items.map(i => (
          <div className="combo-card-item" key={i.id}>
            <div className="combo-card-thumb"><FoodImage item={i} iconSize={18} /></div>
            <span className="combo-card-item-name">{i.name}</span>
            <span className="combo-card-item-price">{money(i.price)}</span>
          </div>
        ))}
      </div>
      <div className="combo-card-footer">
        <span className="combo-card-total">{money(combo.total)}</span>
        <button className="combo-card-btn" onClick={onOrder}>Order This Combo</button>
      </div>
    </div>
  );
}

function OrderCard({ order }) {
  const meta = ORDER_STATUS_META[order.status] || { label: order.status, tone: 'neutral' };
  const dateStr = new Date(order.created_at).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
  const showCode = (order.status === 'paid' || order.status === 'ready') && order.pickup_code;
  const items = order.order_items || [];

  return (
    <div className="order-card">
      <div className="order-card-top">
        <span className="order-card-date">{dateStr}</span>
        <span className={`order-status-pill ${meta.tone}`}>{meta.label}</span>
      </div>

      <div className="order-card-items">
        {items.map((it, idx) => (
          <div className="order-card-item" key={idx}>
            <span><span className="order-card-item-qty">{it.quantity}x</span>{it.item_name_snapshot}</span>
            <span>{money(it.unit_price_snapshot * it.quantity)}</span>
          </div>
        ))}
      </div>

      <div className="order-card-total">
        <span>Total</span>
        <strong>{money(order.total_amount)}</strong>
      </div>

      {showCode && (
        <div className="order-card-code">
          <span className="order-card-code-label">Pickup Code</span>
          <span className="order-card-code-value">{order.pickup_code}</span>
        </div>
      )}
    </div>
  );
}

function Food({ i, n, change, open, filters = {}, toggleSaved, saved }) {
  return (
    <div className={`menu-item${i.soldOut ? ' sold-out' : ''}`} onClick={open}>
      <div className="menu-item-image">
        {i.soldOut && <span className="sold-out-badge">Sold Out</span>}
        <FoodImage item={i} iconSize={32} />
        {toggleSaved && (
          <button
            className={`menu-item-save-btn${saved ? ' saved' : ''}`}
            onClick={e => { e.stopPropagation(); toggleSaved(i.id); }}
            aria-label={saved ? 'Remove from saved' : 'Save for later'}
          >
            <Heart width={15} height={15} strokeWidth={2.5} fill={saved ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>

      <div className="menu-item-details">
        <div className="menu-item-top">
          <div className="menu-item-name">{i.name}</div>
          <div className="menu-item-price-top">
            <span className="currency">KES</span>{i.price}
          </div>
        </div>

        <div className="menu-item-tags">
          {i.halal && filters.halal && <span className="item-tag halal"><DietaryIcon kind="halal" />Halal</span>}
          {i.veg && filters.veg && <span className="item-tag veg"><DietaryIcon kind="veg" />Vegan</span>}
          {i.spicy && filters.spicy && <span className="item-tag spicy"><DietaryIcon kind="spicy" />Spicy</span>}
          {(i.tags || []).map(tag => <span className="item-tag custom" key={tag}>{tag}</span>)}
        </div>

        <div className="menu-item-desc">{i.description}</div>

        <div className="menu-item-bottom">
          {!i.soldOut && (
            n > 0 ? (
              <div className="stepper" onClick={e => e.stopPropagation()}>
                <button className="stepper-btn" onClick={e => { e.stopPropagation(); change(i.id, -1); }}>
                  <Minus width={14} height={14} strokeWidth={3} />
                </button>
                <span className="stepper-value">{n}</span>
                <button className="stepper-btn" onClick={e => { e.stopPropagation(); change(i.id, 1); }}>
                  <Plus width={14} height={14} strokeWidth={3} />
                </button>
              </div>
            ) : (
              <button className="add-btn" onClick={e => { e.stopPropagation(); change(i.id, 1); }}>
                <Plus width={14} height={14} strokeWidth={3} />Add
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}

function VerifyModal({ open, stage, form, setForm, error, sending, onSubmit, onClose }) {
  return (
    <>
      <div className={`modal-overlay${open ? ' visible' : ''}`} onClick={onClose} />
      <div className={`modal verify-modal${open ? ' visible' : ''}`}>
        <button className="modal-close" onClick={onClose} aria-label="Close">
          <X width={18} height={18} strokeWidth={2.5} />
        </button>

        <div className="modal-body">
          {stage === 'form' ? (
            <>
              <div className="verify-modal-title">Verify your email</div>
              <p className="verify-modal-copy">
                Saving food and ordering combos need a verified email — just once, takes a minute.
              </p>

              <label className="verify-field">
                <span>Name</span>
                <input
                  type="text"
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="Your full name"
                />
              </label>

              <label className="verify-field">
                <span>Email</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="you@example.com"
                />
              </label>

              {error && <div className="verify-modal-error">{error}</div>}

              <button className="checkout-btn" disabled={sending} onClick={onSubmit}>
                {sending ? 'Sending…' : 'Send Verification Link'}
              </button>
            </>
          ) : (
            <>
              <div className="verify-modal-title">Check your email</div>
              <p className="verify-modal-copy">
                We sent a link to <b>{form.email}</b>. Tap it and you're verified — no code
                needed. Come back to this tab once you have.
              </p>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function FoodModal({ open, item, qty, setQty, close, add, saved, toggleSaved }) {
  return (
    <>
      <div className={`modal-overlay${open ? ' visible' : ''}`} onClick={close} />
      <div className={`modal${open ? ' visible' : ''}`}>
        {item && (
          <>
            <div className="modal-image">
              <FoodImage item={item} iconSize={56} />
              <button
                className={`modal-save-btn${saved ? ' saved' : ''}`}
                onClick={() => toggleSaved(item.id)}
                aria-label={saved ? 'Remove from saved' : 'Save for later'}
              >
                <Heart width={18} height={18} strokeWidth={2.5} fill={saved ? 'currentColor' : 'none'} />
              </button>
              <button className="modal-close" onClick={close} aria-label="Close">
                <X width={18} height={18} strokeWidth={2.5} />
              </button>
            </div>

            <div className="modal-body">
              <div className="modal-header-row">
                <div className="modal-title">{item.name}</div>
                <div className="modal-price">
                  <span className="currency">KES</span>{item.price}
                </div>
              </div>

              <div className="modal-desc">{item.description}</div>

              <div className="modal-section">
                <div className="modal-section-title">Dietary Information</div>
                <div className="dietary-badges">
                  {item.halal && <span className="dietary-badge halal"><DietaryIcon kind="halal" />Halal Certified</span>}
                  {item.veg && <span className="dietary-badge veg"><DietaryIcon kind="veg" />Vegan</span>}
                  {item.spicy && <span className="dietary-badge spicy"><DietaryIcon kind="spicy" />Spicy</span>}
                  {(item.tags || []).map(tag => <span className="dietary-badge custom" key={tag}>{tag}</span>)}
                </div>
              </div>

              <div className="modal-section">
                <div className="modal-section-title">Ingredients</div>
                <div className="ingredients-list">
                  {item.ingredients.map(ing => (
                    <span className="ingredient-tag" key={ing}>{ing}</span>
                  ))}
                </div>
              </div>

              <div className="modal-section">
                <div className="modal-section-title">Availability</div>
                <div className={`stock-indicator${item.stock === 0 ? ' out' : item.stock < 10 ? ' low' : ''}`}>
                  <span className="dot" />
                  <span>{item.stock === 0 ? 'Sold out' : `${item.stock} servings left`}</span>
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <div className="modal-stepper">
                <button
                  className="modal-stepper-btn"
                  disabled={qty <= 1}
                  onClick={() => setQty(q => Math.max(1, q - 1))}
                >
                  <Minus width={16} height={16} strokeWidth={3} />
                </button>
                <span className="modal-stepper-value">{qty}</span>
                <button className="modal-stepper-btn" onClick={() => setQty(q => q + 1)}>
                  <Plus width={16} height={16} strokeWidth={3} />
                </button>
              </div>

              <button className="modal-add-btn" disabled={item.soldOut} onClick={add}>
                <span>Add to Cart</span>
                <span style={{ opacity: 0.7 }}>|</span>
                <span>{money(item.price * qty)}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function CartSheet({ open, cart, menu, totals, change, close, checkout, budget }) {
  const entries = Object.entries(cart);

  return (
    <>
      <div className={`sheet-overlay${open ? ' visible' : ''}`} onClick={close} />
      <div className={`sheet${open ? ' visible' : ''}`}>
        <div className="sheet-header">
          <span className="sheet-title">Your Order</span>
          <button className="sheet-close" onClick={close} aria-label="Close">
            <X width={18} height={18} strokeWidth={2.5} />
          </button>
        </div>

        <div className="sheet-body">
          {entries.length === 0 ? (
            <div className="empty-cart">
              <ShoppingBag width={48} height={48} strokeWidth={1.5} />
              <h3>Your cart is empty</h3>
              <p>Add items from the menu to get started</p>
            </div>
          ) : (
            entries.map(([id, n]) => {
              const item = menu.find(x => x.id === +id);
              if (!item) return null;
              return (
                <div className="cart-item" key={id}>
                  <div className="cart-item-image">
                    <FoodImage item={item} iconSize={36} />
                  </div>
                  <div className="cart-item-details">
                    <div className="cart-item-name">{item.name}</div>
                    <div className="cart-item-price">{money(item.price)} each</div>
                    <div className="cart-item-actions">
                      <div className="stepper">
                        <button className="stepper-btn" onClick={() => change(item.id, -1)}>
                          <Minus width={14} height={14} strokeWidth={3} />
                        </button>
                        <span className="stepper-value">{n}</span>
                        <button className="stepper-btn" onClick={() => change(item.id, 1)}>
                          <Plus width={14} height={14} strokeWidth={3} />
                        </button>
                      </div>
                      <button
                        className="remove-btn"
                        aria-label={`Remove ${item.name}`}
                        onClick={() => change(item.id, -n)}
                      >
                        <Trash2 width={16} height={16} strokeWidth={2} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="sheet-footer">
          <div className="summary-row">
            <span className="summary-label">Subtotal</span>
            <span className="summary-value">{money(totals.subtotal)}</span>
          </div>
          <div className="summary-row total">
            <span className="summary-label">Total</span>
            <span className="summary-value">{money(totals.subtotal)}</span>
          </div>
          {typeof budget === 'number' && budget > 0 && (
            <div className="summary-row budget-remaining">
              <span className="summary-label">Remaining from your budget</span>
              <span className={`summary-value${totals.subtotal > budget ? ' over' : ''}`}>
                {totals.subtotal > budget
                  ? `${money(totals.subtotal - budget)} over`
                  : money(budget - totals.subtotal)}
              </span>
            </div>
          )}
          <button
            className="checkout-btn"
            disabled={entries.length === 0}
            onClick={checkout}
          >
            Proceed to Checkout
          </button>
        </div>
      </div>
    </>
  );
}

function Checkout({ cart, menu, totals, p, setP, back, pay, loading, error, notifyOnReady, onToggleNotify, notifyVerified }) {
  return (
    <div className="page-screen">
      <Top title="Checkout" back={back} />

      <div className="checkout-section">
        <div className="checkout-section-title">
          <Plus width={20} height={20} strokeWidth={2} />
          Order Summary
        </div>

        {Object.entries(cart).map(([id, n]) => {
          const i = menu.find(x => x.id === +id);
          if (!i) return null;
          return (
            <div className="mini-cart-item" key={id}>
              <span><span className="mini-cart-qty">{n}x</span>{i.name}</span>
              <strong>{money(i.price * n)}</strong>
            </div>
          );
        })}

        <div style={{ borderTop: '1px solid var(--border-light)', marginTop: 12, paddingTop: 12 }}>
          <div className="summary-row total">
            <span className="summary-label">Total</span>
            <span className="summary-value">{money(totals.subtotal)}</span>
          </div>
        </div>
      </div>

      <div className="checkout-section">
        <div className="checkout-section-title">
          <MapPin width={20} height={20} strokeWidth={2} />
          Pickup or Delivery
        </div>

        <div className="radio-cards">
          <div className="radio-card selected">
            <div className="radio-circle">
              <Check width={12} height={12} strokeWidth={4} color="white" />
            </div>
            <div className="radio-content">
              <div className="radio-title">Pickup at Dining Hall</div>
              <div className="radio-subtitle">Skip the queue, collect at the counter</div>
            </div>
            <span className="radio-badge">Free</span>
          </div>

          <div className="radio-card disabled">
            <div className="radio-circle" />
            <div className="radio-content">
              <div className="radio-title">Delivery to Lecture Hall</div>
              <div className="radio-subtitle">Coming soon &mdash; runner service</div>
            </div>
            <span className="radio-badge soon">Soon</span>
          </div>
        </div>
      </div>

      <div className="checkout-section">
        <div className="checkout-section-title">
          <CircleUserRound width={20} height={20} strokeWidth={2} />
          Your Details
        </div>

        <div className="form-group">
          <label className="form-label">Full Name</label>
          <input
            className="form-input"
            value={p.name}
            onChange={e => setP({ ...p, name: e.target.value })}
            placeholder="e.g. John Kamau"
          />
        </div>

        <div className="form-group">
          <label className="form-label">M-Pesa Phone Number</label>
          <input
            className="form-input"
            value={p.phone}
            onChange={e => setP({ ...p, phone: e.target.value })}
            placeholder="e.g. 0712 345 678"
            maxLength={12}
          />
          <p className="input-hint">We'll send the M-Pesa STK push to this number</p>
        </div>

        <label className="notify-toggle-row">
          <span className="notify-toggle-copy">
            <span className="notify-toggle-title">Email me when my order is ready</span>
            <span className="notify-toggle-sub">
              {notifyOnReady && notifyVerified
                ? "You'll get an email the moment staff pack your order."
                : 'Optional — needs a quick one-time email verification.'}
            </span>
          </span>
          <span
            className={`notify-toggle-switch${notifyOnReady && notifyVerified ? ' on' : ''}`}
            role="switch"
            aria-checked={notifyOnReady && notifyVerified}
            onClick={onToggleNotify}
          >
            <span className="notify-toggle-knob" />
          </span>
        </label>
      </div>

      {error && <div className="form-error">{error}</div>}

      <div style={{ padding: '0 20px 28px' }}>
        <button className="checkout-btn mpesa" onClick={pay} disabled={loading} style={{ opacity: loading ? 0.65 : 1 }}>
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <CreditCard width={20} height={20} strokeWidth={2} />
            {loading ? 'Creating order...' : 'Pay with M-Pesa'}
          </span>
        </button>
      </div>
    </div>
  );
}

function Payment({ phone, total, order, back, onConfirmed }) {
  const [state, setState] = useState('ready');
  const sendingRef = useRef(false);

  const startPayment = async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setState('sending');

    try {
      await callFunction('daraja-stk-v3', {
        order_id: order?.id,
        phone
      });

      setState('sent');
    } catch (error) {
      console.error('STK Push failed:', error);
      setState('error');
    } finally {
      sendingRef.current = false;
    }
  };

  useEffect(() => {
    if (state !== 'sent') return;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 40;

    const poll = async () => {
      if (cancelled) return;
      attempts += 1;

      try {
        const fresh = await fetchOrder(order.id);
        if (fresh.status === 'paid') {
          onConfirmed(fresh);
          return;
        }
      } catch (e) {
        console.error('Polling order status failed:', e);
      }

      if (attempts >= maxAttempts) {
        if (!cancelled) setState('timeout');
        return;
      }
      setTimeout(poll, 3000);
    };

    const timer = setTimeout(poll, 3000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [state, order?.id]);

  return (
    <div className="page-screen payment-screen">
      <div className="checkout-header" style={{ background: 'var(--surface)' }}>
        <button className="back-btn" onClick={back} aria-label="Back">
          <ArrowLeft width={20} height={20} strokeWidth={2.5} />
        </button>
        <h1>Payment</h1>
      </div>

      <div className="payment-content">
        <div className="mpesa-logo">
          <CreditCard width={32} height={32} strokeWidth={2} />
        </div>

        <h2 className="payment-title">M-Pesa Payment</h2>
        <p className="payment-subtitle">
          {state === 'ready' && 'Tap below to send an STK push to your phone. Enter your M-Pesa PIN to complete the payment.'}
          {state === 'sending' && 'Sending the payment request to M-Pesa...'}
          {state === 'sent' && 'Check your phone and enter your M-Pesa PIN. This page will update automatically once payment is confirmed.'}
          {state === 'error' && 'We could not send the M-Pesa request.'}
          {state === 'timeout' && "We're still waiting for M-Pesa to confirm this payment."}
        </p>

        <div className="payment-phone">
          <div className="payment-phone-label">Sending to</div>
          <div className="payment-phone-number">{phone}</div>
        </div>

        <div className="payment-amount-box">
          <div className="payment-amount-label">Amount to Pay</div>
          <div className="payment-amount-value">{money(total)}</div>
        </div>

        {(state === 'sending' || state === 'sent') && (
          <div className="stk-simulation">
            <div className="stk-spinner" />
            <div className="stk-simulation-title">
              {state === 'sending' ? 'Sending STK Push' : 'Waiting for Confirmation'}
            </div>
            <p className="stk-simulation-text">
              {state === 'sending'
                ? 'Contacting M-Pesa...'
                : "Your order will confirm automatically once Safaricom notifies us. Don't close this page."}
            </p>
          </div>
        )}

        {state === 'error' && (
          <div className="payment-failed visible">
            <div className="payment-failed-icon">
              <X width={20} height={20} strokeWidth={2.5} />
            </div>
            <div className="payment-failed-title">Payment request failed</div>
            <p className="payment-failed-text">
              We couldn't send the M-Pesa request. Your order has not been marked as paid.
            </p>
            <div className="payment-failed-actions">
              <button className="btn-primary" onClick={() => setState('ready')}>Try Again</button>
              <button className="btn-secondary" onClick={back}>Change Details</button>
            </div>
          </div>
        )}

        {state === 'timeout' && (
          <div className="payment-failed warning visible">
            <div className="payment-failed-icon">
              <ArrowLeft width={20} height={20} strokeWidth={2.5} style={{ transform: 'rotate(90deg)' }} />
            </div>
            <div className="payment-failed-title">Still waiting on confirmation</div>
            <p className="payment-failed-text">
              This is taking longer than usual. If you completed the M-Pesa prompt, your order will confirm shortly.
            </p>
            <div className="payment-failed-actions">
              <button className="btn-primary" onClick={() => setState('ready')}>Try Again</button>
            </div>
          </div>
        )}

        {state === 'ready' && (
          <div className="payment-actions">
            <button className="btn-primary" onClick={startPayment}>Send STK Push</button>
          </div>
        )}
      </div>
    </div>
  );
}

function Ticket({ order, cart, menu, totals, done }) {
  const meal = getMealWindow();
  const now = new Date();
  const dateStr = `${now.getDate()} ${now.toLocaleString('en-GB', { month: 'short' })} ${now.getFullYear()}`;
  const entries = Object.entries(cart);
  const [liveStatus, setLiveStatus] = useState(order?.status);

  useEffect(() => {
    setLiveStatus(order?.status);
  }, [order?.id]);

  useEffect(() => {
    if (liveStatus !== 'paid' || !order?.id) return;

    let cancelled = false;
    const poll = async () => {
      try {
        const fresh = await fetchOrder(order.id);
        if (!cancelled && fresh.status !== liveStatus) setLiveStatus(fresh.status);
      } catch (e) {
        console.error('Ticket status poll failed:', e);
      }
    };

    const interval = setInterval(poll, 8000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [liveStatus, order?.id]);

  const isReady = liveStatus === 'ready';

  return (
    <div className="page-screen ticket-screen">
      <div className="ticket-header">
        <div className={`ticket-success-icon${isReady ? '' : ' preparing'}`}>
          {isReady
            ? <Check width={32} height={32} strokeWidth={3} color="white" />
            : <Soup width={28} height={28} strokeWidth={2} color="white" />}
        </div>
        <h2>{isReady ? 'Ready for Pickup!' : 'Order Confirmed'}</h2>
        <p>
          {isReady
            ? 'Show this at the serving counter'
            : "We're preparing your order — this updates automatically once it's packed"}
        </p>
      </div>

      <div className="receipt">
        <div className="receipt-inner">
          <div className="receipt-top">
            <div className="receipt-logo">MENSA</div>
            <div className="receipt-meta">{dateStr} &middot; {meal.name}</div>
          </div>

          <div className={`ticket-status-banner${isReady ? ' ready' : ''}`}>
            {isReady ? 'Ready for pickup' : 'Being prepared — not ready yet'}
          </div>

          <div className="receipt-code-section">
            <div className="receipt-code-label">Pickup Code</div>
            <div className="receipt-code">{order?.pickup_code || '-----'}</div>
            {order?.id && (
              <div className="receipt-meta" style={{ marginTop: 10 }}>
                Order #{order.id.slice(0, 8).toUpperCase()}
              </div>
            )}
          </div>

          <div className="receipt-items">
            {entries.map(([id, n]) => {
              const item = menu.find(x => x.id === +id);
              if (!item) return null;
              return (
                <div className="receipt-item" key={id}>
                  <div className="receipt-item-name">
                    <span className="receipt-item-qty">{n}</span>{item.name}
                  </div>
                  <span>{money(item.price * n)}</span>
                </div>
              );
            })}
          </div>

          <div className="receipt-totals">
            <div className="receipt-total-row">
              <span>Subtotal</span>
              <span>{money(totals.subtotal)}</span>
            </div>
            <div className="receipt-total-row grand">
              <span>Total Paid</span>
              <span>{money(order?.total_amount)}</span>
            </div>
          </div>
        </div>
      </div>

      <div style={{ padding: '24px 20px 40px', width: '100%' }}>
        <button className="checkout-btn" onClick={done}>Back to Menu</button>
      </div>
    </div>
  );
}

function Profile({ p, setP, back, save, error }) {
  return (
    <div className="page-screen profile-screen">
      <div className="profile-header">
        <button className="back-btn" onClick={back} aria-label="Back">
          <ArrowLeft width={20} height={20} strokeWidth={2.5} />
        </button>
        <h1>My Profile</h1>
      </div>

      <div className="profile-content">
        <div className="profile-avatar">
          <CircleUserRound width={36} height={36} strokeWidth={1.5} />
        </div>

        <div className="profile-section">
          <div className="profile-section-title">Personal Information</div>

          <div className="profile-field">
            <label className="profile-label">Full Name</label>
            <input
              className="profile-input"
              value={p.name}
              onChange={e => setP({ ...p, name: e.target.value })}
              placeholder="e.g. John Kamau"
            />
          </div>

          <div className="profile-field">
            <label className="profile-label">Student ID Number</label>
            <input
              className="profile-input"
              value={p.studentId}
              onChange={e => setP({ ...p, studentId: e.target.value })}
              placeholder="e.g. UZ-2023-004521"
            />
            <p className="profile-hint">Your university registration number</p>
          </div>
        </div>

        <div className="profile-section">
          <div className="profile-section-title">Contact Details</div>

          <div className="profile-field">
            <label className="profile-label">Phone Number</label>
            <input
              className="profile-input"
              value={p.phone}
              onChange={e => setP({ ...p, phone: e.target.value })}
              placeholder="e.g. 0712 345 678"
              maxLength={12}
            />
            <p className="profile-hint">Used for M-Pesa payments and order lookup</p>
          </div>

          <div className="profile-field">
            <label className="profile-label">Email Address</label>
            <input
              className="profile-input"
              value={p.email}
              onChange={e => setP({ ...p, email: e.target.value })}
              placeholder="e.g. john.kamau@uzima.ac.ke"
            />
            <p className="profile-hint">For receipts and account notifications</p>
          </div>
        </div>

        <div className="profile-section">
          <div className="profile-section-title">Dietary Preference</div>

          <div className="profile-field">
            <label className="profile-label">Meal Preference</label>
            <select
              className="profile-select"
              value={p.dietary}
              onChange={e => setP({ ...p, dietary: e.target.value })}
            >
              <option value="standard">Standard (All Foods)</option>
              <option value="halal">Halal Only</option>
            </select>
            <p className="profile-hint">Halal Only turns on the Halal filter on the menu when you save</p>
          </div>
        </div>

        {error && <div className="form-error">{error}</div>}

        <button className="profile-save-btn" onClick={save}>Save Profile</button>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
