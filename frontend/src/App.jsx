import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './hooks/useAuth';
import AppLayout from './components/common/AppLayout';
import ProtectedRoute from './components/common/ProtectedRoute';
import PublicRoute from './components/common/PublicRoute';
import Loader from './components/common/Loader';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import UserDashboard from './pages/user/UserDashboard';
import WaterHistory from './pages/user/WaterHistory';
import PaymentPage from './pages/user/PaymentPage';
import DeviceStatus from './pages/user/DeviceStatus';
import Profile from './pages/user/Profile';
import AdminDashboard from './pages/admin/AdminDashboard';
import ManageUsers from './pages/admin/ManageUsers';
import ManageDevices from './pages/admin/ManageDevices';
import ManageAllowances from './pages/admin/ManageAllowances';
import ManagePenalties from './pages/admin/ManagePenalties';
import ManagePayments from './pages/admin/ManagePayments';
import Reports from './pages/admin/Reports';
import NotFound from './pages/NotFound';

const HomeRedirect = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return <Loader fullScreen label="Preparing your workspace..." />;
  }

  return <Navigate to={user ? (user.role === 'admin' ? '/admin' : '/dashboard') : '/login'} replace />;
};

const App = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route
            path="/login"
            element={
              <PublicRoute>
                <Login />
              </PublicRoute>
            }
          />
          <Route
            path="/register"
            element={
              <PublicRoute>
                <Register />
              </PublicRoute>
            }
          />

          <Route
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allowedRoles={['user']}>
                  <UserDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/water-history"
              element={
                <ProtectedRoute allowedRoles={['user']}>
                  <WaterHistory />
                </ProtectedRoute>
              }
            />
            <Route
              path="/payments"
              element={
                <ProtectedRoute allowedRoles={['user']}>
                  <PaymentPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/device"
              element={
                <ProtectedRoute allowedRoles={['user']}>
                  <DeviceStatus />
                </ProtectedRoute>
              }
            />
            <Route path="/profile" element={<Profile />} />

            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/users"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <ManageUsers />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/devices"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <ManageDevices />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/allowances"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <ManageAllowances />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/penalties"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <ManagePenalties />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/payments"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <ManagePayments />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/reports"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <Reports />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
