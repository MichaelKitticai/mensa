import { useState } from 'react';
import { LayoutDashboard, UtensilsCrossed, Package, ClipboardList, Users, ChevronLeft, ChevronRight } from 'lucide-react';
import AnalyticsView from './AnalyticsView.jsx';
import MenuManagement from './MenuManagement.jsx';
import StockView from './StockView.jsx';
import OrdersMonitor from './OrdersMonitor.jsx';
import StaffAccounts from './StaffAccounts.jsx';

const NAV = [
  { key: 'analytics', label: 'Analytics', icon: LayoutDashboard },
  { key: 'menu', label: 'Menu', icon: UtensilsCrossed },
  { key: 'stock', label: "Today's Stock", icon: Package },
  { key: 'orders', label: 'Orders', icon: ClipboardList },
  { key: 'staff', label: 'Staff Accounts', icon: Users }
];

export default function AdminDashboard({ currentUserId }) {
  const [tab, setTab] = useState('analytics');
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="admin-layout">
      <aside className={collapsed ? 'admin-sidebar collapsed' : 'admin-sidebar'}>
        <button className="sidebar-toggle" onClick={() => setCollapsed(c => !c)} aria-label="Toggle sidebar">
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
        <nav>
          {NAV.map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                className={tab === item.key ? 'sidebar-item active' : 'sidebar-item'}
                onClick={() => setTab(item.key)}
                title={item.label}
              >
                <Icon size={18} />
                {!collapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </aside>
      <div className="admin-content">
        {tab === 'analytics' && <AnalyticsView onNavigate={setTab} />}
        {tab === 'menu' && <MenuManagement />}
        {tab === 'stock' && <StockView />}
        {tab === 'orders' && <OrdersMonitor />}
        {tab === 'staff' && <StaffAccounts currentUserId={currentUserId} />}
      </div>
    </div>
  );
}
