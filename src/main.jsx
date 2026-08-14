import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft, Check, ChevronRight, CircleUserRound, Clock3,
  CreditCard, Flame, Leaf, MapPin, Minus, Plus, Search,
  ShoppingBag, X
} from 'lucide-react';
import { callFunction } from './supabase';
import './styles.css';

const MENU = [
  { id: 1, name: 'Chicken Biryani', description: 'Fragrant basmati rice with spiced chicken and herbs', price: 180, cat: 'mains', img: 'https://images.unsplash.com/photo-1563379091339-03246963d96c?w=900&h=700&fit=crop', ingredients: ['Basmati rice', 'Chicken', 'Onion', 'Ginger', 'Garlic', 'Garam masala'], halal: true, spicy: true, veg: false },
  { id: 2, name: 'Beef Pilau', description: 'Kenyan-style pilau with tender beef and aromatic spices', price: 160, cat: 'mains', img: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?w=900&h=700&fit=crop', ingredients: ['Rice', 'Beef', 'Onion', 'Pilau masala'], halal: true, spicy: false, veg: false },
  { id: 3, name: 'Githeri Special', description: 'Maize and bean mix with avocado and greens', price: 90, cat: 'mains', img: 'https://images.unsplash.com/photo-1512621776951-a57141e2eefd?w=900&h=700&fit=crop', ingredients: ['Maize', 'Beans', 'Avocado', 'Spinach'], halal: true, spicy: false, veg: true },
  { id: 4, name: 'Spicy Fries', description: 'Crispy golden fries tossed in peri-peri seasoning', price: 80, cat: 'sides', img: 'https://images.unsplash.com/photo-1630384060421-cb20d0e0649d?w=900&h=700&fit=crop', ingredients: ['Potatoes', 'Oil', 'Peri-peri seasoning', 'Salt'], halal: true, spicy: true, veg: true },
  { id: 5, name: 'Vegetable Samosas', description: 'Crispy pastry filled with seasoned vegetables', price: 50, cat: 'sides', img: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=900&h=700&fit=crop', ingredients: ['Wheat pastry', 'Potato', 'Peas', 'Carrot', 'Spices'], halal: true, spicy: true, veg: true },
  { id: 6, name: 'Fresh Passion Juice', description: 'Chilled passion fruit juice, no added sugar', price: 50, cat: 'drinks', img: 'https://images.unsplash.com/photo-1621263764928-df1444c5e859?w=900&h=700&fit=crop', ingredients: ['Passion fruit', 'Water', 'Ice'], halal: true, spicy: false, veg: true },
  { id: 7, name: 'Mango Juice', description: 'Sweet mango blend, served ice cold', price: 50, cat: 'drinks', img: 'https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?w=900&h=900&fit=crop', ingredients: ['Mango', 'Water', 'Ice'], halal: true, spicy: false, veg: true },
  { id: 8, name: 'Bottled Water', description: 'Chilled mineral water, 500ml', price: 30, cat: 'drinks', img: 'https://images.unsplash.com/photo-1548839140-29a749e1cf4d?w=900&h=900&fit=crop', ingredients: ['Mineral water'], halal: true, spicy: false, veg: true },
  { id: 9, name: 'Banana', description: 'Ripe sweet banana', price: 20, cat: 'extras', img: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=900&h=900&fit=crop', ingredients: ['Banana'], halal: true, spicy: false, veg: true }
];

const labels = {
  mains: 'Mains',
  sides: 'Sides & Snacks',
  drinks: 'Drinks',
  extras: 'Fruits & Extras'
};

const money = n => `KES ${Number(n || 0).toLocaleString()}`;

function Top({ title, back }) {
  return (
    <div className="top">
      <button className="icon" onClick={back}>
        <ArrowLeft />
      </button>
      <h1>{title}</h1>
    </div>
  );
}

function App() {
  const [screen, setScreen] = useState('menu');
  const [cart, setCart] = useState({});
  const [modal, setModal] = useState(null);
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState({
    halal: false,
    spicy: false,
    veg: false
  });
  const [profile, setProfile] = useState({
    name: '',
    studentId: '',
    phone: '',
    email: ''
  });
  const [order, setOrder] = useState(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');

  const items = useMemo(
    () =>
      MENU.filter(
        i =>
          (cat === 'all' || i.cat === cat) &&
          (!filters.halal || i.halal) &&
          (!filters.spicy || i.spicy) &&
          (!filters.veg || i.veg) &&
          (!q || i.name.toLowerCase().includes(q.toLowerCase()))
      ),
    [cat, q, filters]
  );

  const totals = useMemo(
    () =>
      Object.entries(cart).reduce(
        (a, [id, n]) => {
          const i = MENU.find(x => x.id === +id);
          return i
            ? {
                count: a.count + n,
                subtotal: a.subtotal + i.price * n
              }
            : a;
        },
        { count: 0, subtotal: 0 }
      ),
    [cart]
  );

  const change = (id, d) =>
    setCart(c => {
      const next = { ...c };
      const value = (next[id] || 0) + d;

      if (value <= 0) delete next[id];
      else next[id] = value;

      return next;
    });

  const createOrder = async () => {
    if (!profile.name.trim() || !profile.phone.trim()) {
      setOrderError('Please enter your full name and M-Pesa phone number.');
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
        }))
      });

      setOrder(result);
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

  if (screen === 'profile') {
    return (
      <Profile
        p={profile}
        setP={setProfile}
        back={() => setScreen('menu')}
      />
    );
  }

  if (screen === 'checkout') {
    return (
      <Checkout
        cart={cart}
        totals={totals}
        p={profile}
        setP={setProfile}
        back={() => setScreen('menu')}
        pay={createOrder}
        loading={creatingOrder}
        error={orderError}
      />
    );
  }

  if (screen === 'payment') {
    return (
      <Payment
        phone={profile.phone}
        total={order?.total_amount ?? totals.subtotal}
        order={order}
        back={() => setScreen('checkout')}
      />
    );
  }

  if (screen === 'ticket') {
    return (
      <Ticket
        order={order}
        done={() => {
          setCart({});
          setOrder(null);
          setScreen('menu');
        }}
      />
    );
  }

  return (
    <div className="app">
      <header>
        <div className="header-top">
          <div className="location">
            <MapPin /> Kadi University Dining Hall
          </div>

          <button
            className="icon"
            onClick={() => setScreen('profile')}
          >
            <CircleUserRound />
          </button>
        </div>

        <div className="search">
          <Search />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search today's menu..."
          />
        </div>
      </header>

      <div className="meal-banner">
        <div>
          <span className="eyebrow">LUNCH MENU</span>
          <h2>What's on today?</h2>
          <p>See what's available before you queue.</p>
        </div>

        <div className="meal-time">
          <Clock3 />
          <span>Lunch service</span>
        </div>
      </div>

      <div className="pills">
        {['all', 'mains', 'sides', 'drinks', 'extras'].map(x => (
          <button
            key={x}
            className={cat === x ? 'active' : ''}
            onClick={() => setCat(x)}
          >
            {x === 'all' ? 'All Items' : labels[x]}
          </button>
        ))}
      </div>

      <div className="pills filters">
        <button
          className={filters.halal ? 'active' : ''}
          onClick={() =>
            setFilters(f => ({ ...f, halal: !f.halal }))
          }
        >
          <Check /> Halal
        </button>

        <button
          className={filters.spicy ? 'active' : ''}
          onClick={() =>
            setFilters(f => ({ ...f, spicy: !f.spicy }))
          }
        >
          <Flame /> Spicy
        </button>

        <button
          className={filters.veg ? 'active' : ''}
          onClick={() =>
            setFilters(f => ({ ...f, veg: !f.veg }))
          }
        >
          <Leaf /> Vegetarian
        </button>
      </div>

      <main className="menu-content">
        {['mains', 'sides', 'drinks', 'extras'].map(c => {
          const xs = items.filter(i => i.cat === c);

          if (!xs.length) return null;

          return (
            <section key={c}>
              <div className="sectionhead">
                <h2>{labels[c]}</h2>
                <span>{xs.length} items</span>
              </div>

              {xs.map(i => (
                <Food
                  key={i.id}
                  i={i}
                  n={cart[i.id] || 0}
                  change={change}
                  open={() => setModal(i)}
                />
              ))}
            </section>
          );
        })}
      </main>

      {totals.count > 0 && (
        <div className="cartbar">
          <button onClick={() => setScreen('checkout')}>
            <span>
              <ShoppingBag /> {totals.count}{' '}
              {totals.count === 1 ? 'item' : 'items'}
            </span>

            <b>
              {money(totals.subtotal)} <ChevronRight />
            </b>
          </button>
        </div>
      )}

      {modal && (
        <Modal
          i={modal}
          n={cart[modal.id] || 0}
          change={change}
          close={() => setModal(null)}
        />
      )}
    </div>
  );
}

function Food({ i, n, change, open }) {
  return (
    <article className="food" onClick={open}>
      <img src={i.img} alt="" />

      <div className="food-body">
        <div className="foodtop">
          <div>
            <h3>{i.name}</h3>
            <p>{i.description}</p>
          </div>

          <strong>{money(i.price)}</strong>
        </div>

        <div className="tags">
          {i.halal && <span className="halal">Halal</span>}
          {i.spicy && (
            <span>
              <Flame /> Spicy
            </span>
          )}
          {i.veg && (
            <span>
              <Leaf /> Veg
            </span>
          )}
        </div>

        <div className="foodbottom">
          {n ? (
            <div className="step">
              <button
                onClick={e => {
                  e.stopPropagation();
                  change(i.id, -1);
                }}
              >
                <Minus />
              </button>

              <b>{n}</b>

              <button
                onClick={e => {
                  e.stopPropagation();
                  change(i.id, 1);
                }}
              >
                <Plus />
              </button>
            </div>
          ) : (
            <button
              className="add"
              onClick={e => {
                e.stopPropagation();
                change(i.id, 1);
              }}
            >
              <Plus /> Add
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function Modal({ i, n, change, close }) {
  return (
    <div className="overlay" onClick={close}>
      <div
        className="modal"
        onClick={e => e.stopPropagation()}
      >
        <div className="modalimg">
          <img src={i.img} alt="" />

          <button className="icon close" onClick={close}>
            <X />
          </button>
        </div>

        <div className="modalbody">
          <div className="modal-title">
            <div>
              <h2>{i.name}</h2>
              <p>{i.description}</p>
            </div>

            <strong>{money(i.price)}</strong>
          </div>

          <div className="tags">
            {i.halal && <span className="halal">Halal</span>}
            {i.spicy && (
              <span>
                <Flame /> Spicy
              </span>
            )}
            {i.veg && (
              <span>
                <Leaf /> Vegetarian
              </span>
            )}
          </div>

          <div className="detail">
            <h4>Ingredients</h4>
            <p>{i.ingredients.join(' · ')}</p>
          </div>

          <div className="modalfoot">
            <div className="step">
              <button onClick={() => change(i.id, -1)}>
                <Minus />
              </button>

              <b>{Math.max(1, n)}</b>

              <button onClick={() => change(i.id, 1)}>
                <Plus />
              </button>
            </div>

            <button
              className="primary"
              onClick={() => {
                if (!n) change(i.id, 1);
                close();
              }}
            >
              {n ? 'Update cart' : 'Add to cart'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Checkout({
  cart,
  totals,
  p,
  setP,
  back,
  pay,
  loading,
  error
}) {
  return (
    <div className="page">
      <Top title="Checkout" back={back} />

      <div className="checkout-section">
        <div className="checkout-title">
          <ShoppingBag /> Order Summary
        </div>

        {Object.entries(cart).map(([id, n]) => {
          const i = MENU.find(x => x.id === +id);

          return (
            <div className="mini-line" key={id}>
              <span>
                <b>{n}x</b> {i.name}
              </span>

              <strong>{money(i.price * n)}</strong>
            </div>
          );
        })}

        <div className="totals">
          <div className="grand">
            <span>Total</span>
            <b>{money(totals.subtotal)}</b>
          </div>
        </div>
      </div>

      <div className="checkout-section">
        <div className="checkout-title">
          <MapPin /> Pickup
        </div>

        <div className="radio-card selected">
          <div className="radio-circle">
            <Check />
          </div>

          <div>
            <b>Dining Hall Counter</b>
            <span>Pick up at the serving counter</span>
          </div>
        </div>
      </div>

      <div className="checkout-section">
        <div className="checkout-title">
          <CircleUserRound /> Your Details
        </div>

        {[
          ['name', 'Full Name', 'e.g. John Kamau'],
          ['phone', 'M-Pesa Phone Number', 'e.g. 0712 345 678'],
          ['studentId', 'Student ID Number', 'e.g. UZ-2023-004521'],
          ['email', 'Email Address', 'e.g. john@example.com']
        ].map(([k, l, ph]) => (
          <label className="form-group" key={k}>
            {l}

            <input
              value={p[k]}
              onChange={e =>
                setP({
                  ...p,
                  [k]: e.target.value
                })
              }
              placeholder={ph}
            />
          </label>
        ))}
      </div>

      {error && (
        <div
          style={{
            margin: '0 20px 16px',
            padding: '12px 14px',
            borderRadius: '10px',
            background: '#fff0ed',
            color: '#b42318',
            fontSize: '12px',
            lineHeight: 1.4
          }}
        >
          {error}
        </div>
      )}

      <div className="bottom-action">
        <button
          className="primary wide"
          onClick={pay}
          disabled={loading}
          style={{
            opacity: loading ? 0.65 : 1
          }}
        >
          <CreditCard />
          {loading ? 'Creating order...' : 'Continue to M-Pesa'}
        </button>
      </div>
    </div>
  );
}

function Payment({ phone, total, order, back }) {
  const [state, setState] = useState('ready');

  const startPayment = async () => {
    setState('sending');

    try {
      await callFunction('daraja-stk-v3', {
        order_id: order?.id,
        phone_number: phone
      });

      setState('sent');
    } catch (error) {
      console.error('STK Push failed:', error);
      setState('error');
    }
  };

  return (
    <div className="page payment-page">
      <Top title="Payment" back={back} />

      <div className="payment">
        <div className="mpesa-logo">
          <CreditCard />
        </div>

        <h2>M-Pesa Payment</h2>

        <p>
          An STK push will be sent to your phone. Enter your
          M-Pesa PIN to complete the payment.
        </p>

        <div className="payment-phone">
          <small>Sending to</small>
          <strong>{phone}</strong>
        </div>

        <div className="payment-amount">
          <small>Amount to Pay</small>
          <strong>{money(total)}</strong>
        </div>

        {state === 'ready' && (
          <div className="payment-box">
            <b>Ready for STK Push</b>
            <p>
              Tap below to send the payment request to your
              phone.
            </p>

            <button
              className="primary wide"
              onClick={startPayment}
            >
              Send STK Push
            </button>
          </div>
        )}

        {state === 'sending' && (
          <div className="payment-box">
            <div className="spinner" />
            <b>Sending STK Push</b>
            <p>Contacting M-Pesa...</p>
          </div>
        )}

        {state === 'sent' && (
          <div className="payment-box">
            <div className="success-dot">
              <Check />
            </div>

            <b>STK Push sent</b>

            <p>
              Check your phone and enter your M-Pesa PIN.
              Your order will be confirmed after Safaricom
              confirms the payment.
            </p>
          </div>
        )}

        {state === 'error' && (
          <div className="payment-box">
            <b>Payment request failed</b>

            <p>
              We couldn't send the M-Pesa request. Your order
              has not been marked as paid.
            </p>

            <button
              className="primary wide"
              onClick={() => setState('ready')}
            >
              Try Again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Ticket({ order, done }) {
  return (
    <div className="page ticket-page">
      <div className="ticket-header">
        <div className="checkcircle">
          <Check />
        </div>

        <h2>Order Confirmed</h2>
        <p>Your order has been paid successfully.</p>
      </div>

      <div className="receipt">
        <div className="receipt-top">
          <b>MENSA</b>
          <small>Pickup Code</small>

          <strong className="pickup-code">
            {order?.pickup_code || order?.code || '-----'}
          </strong>

          <small>
            Show this code at the serving counter
          </small>
        </div>

        <div className="receipt-totals">
          <div className="grand">
            <span>Total Paid</span>
            <b>{money(order?.total_amount)}</b>
          </div>
        </div>

        <div className="receipt-ref">
          Order ID: {order?.id || 'Pending'}
        </div>
      </div>

      <div className="bottom-action">
        <button className="primary wide" onClick={done}>
          Back to Menu
        </button>
      </div>
    </div>
  );
}

function Profile({ p, setP, back }) {
  return (
    <div className="page">
      <Top title="My Profile" back={back} />

      <div className="profile-content">
        <div className="avatar">
          <CircleUserRound />
        </div>

        <div className="checkout-section">
          <h3>Personal Information</h3>

          {[
            ['name', 'Full Name', 'e.g. John Kamau'],
            ['studentId', 'Student ID Number', 'e.g. UZ-2023-004521'],
            ['phone', 'Phone Number', 'e.g. 0712 345 678'],
            ['email', 'Email Address', 'e.g. john@example.com']
          ].map(([k, l, ph]) => (
            <label className="form-group" key={k}>
              {l}

              <input
                value={p[k]}
                onChange={e =>
                  setP({
                    ...p,
                    [k]: e.target.value
                  })
                }
                placeholder={ph}
              />
            </label>
          ))}
        </div>

        <div className="bottom-action">
          <button className="primary wide" onClick={back}>
            Save Profile
          </button>
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
