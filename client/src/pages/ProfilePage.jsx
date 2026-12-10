import { useState, useRef } from 'react';
import { useAuth } from '../features/auth/AuthContext.jsx';
import { useToast } from '../app/providers/ToastContext.jsx';
import * as authApi from '../features/auth/authApi.js';
import PageHeader from '../components/common/PageHeader.jsx';

/** Resolve a full URL for a server-side avatar path like /uploads/avatars/42.jpg */
function avatarUrl(path) {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  const base = (import.meta?.env?.VITE_API_BASE_URL || 'http://localhost:5000/api/v1')
    .replace('/api/v1', '');
  return `${base}${path}`;
}

export default function ProfilePage() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const fileInputRef = useRef(null);

  // ── Profile edit ──────────────────────────────────────────────
  const [name, setName] = useState(user?.name || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState(null);
  const [profileError, setProfileError] = useState(null);

  // ── Photo state ───────────────────────────────────────────────
  const [photoPreview, setPhotoPreview] = useState(null);   // local object URL before upload
  const [photoFile, setPhotoFile] = useState(null);          // File object
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoMsg, setPhotoMsg] = useState(null);
  const [photoError, setPhotoError] = useState(null);

  // ── Password ──────────────────────────────────────────────────
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdMsg, setPwdMsg] = useState(null);
  const [pwdError, setPwdError] = useState(null);

  const userRoles = user?.roles || [];
  const initials = user?.name
    ? user.name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : 'U';

  // Current avatar — prefer local preview, then server URL, then null (shows initials)
  const currentPhotoSrc = photoPreview || avatarUrl(user?.profile_photo_url);

  // ── Handlers ──────────────────────────────────────────────────
  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    setPhotoMsg(null);

    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Image must be under 5 MB.');
      return;
    }
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please select a valid image (JPEG, PNG, WebP, or GIF).');
      return;
    }
    // Show local preview
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(URL.createObjectURL(file));
    setPhotoFile(file);
  }

  async function handlePhotoUpload() {
    if (!photoFile) return;
    setPhotoUploading(true);
    setPhotoError(null);
    setPhotoMsg(null);
    try {
      await authApi.uploadProfilePhoto(photoFile);
      await refresh();
      toast.success('Profile photo updated successfully.');
      URL.revokeObjectURL(photoPreview);
      setPhotoPreview(null);
      setPhotoFile(null);
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.message || 'Upload failed.');
      setPhotoError(err.response?.data?.error?.message || err.message || 'Upload failed.');
    } finally {
      setPhotoUploading(false);
    }
  }

  async function handlePhotoRemove() {
    if (!window.confirm('Remove your profile photo? Your initials will be shown instead.')) return;
    setPhotoUploading(true);
    setPhotoError(null);
    setPhotoMsg(null);
    try {
      await authApi.removeProfilePhoto();
      await refresh();
      if (photoPreview) { URL.revokeObjectURL(photoPreview); setPhotoPreview(null); }
      setPhotoFile(null);
      toast.success('Profile photo removed.');
    } catch (err) {
      toast.error(err.message || 'Failed to remove photo.');
      setPhotoError(err.message || 'Failed to remove photo.');
    } finally {
      setPhotoUploading(false);
    }
  }

  async function handleProfileSubmit(e) {
    e.preventDefault();
    setProfileMsg(null);
    setProfileError(null);
    if (!name.trim()) { setProfileError('Full name cannot be blank.'); return; }
    setProfileSaving(true);
    try {
      await authApi.updateProfile({ name: name.trim() });
      await refresh();
      toast.success('Profile updated successfully.');
      setProfileMsg('Profile updated successfully.');
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to update profile.';
      toast.error(msg);
      setProfileError(msg);
    } finally {
      setProfileSaving(false);
    }
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    setPwdMsg(null);
    setPwdError(null);
    if (!currentPassword) { setPwdError('Please enter your current password.'); return; }
    if (!newPassword || newPassword.length < 8) { setPwdError('New password must be at least 8 characters long.'); return; }
    if (newPassword !== confirmPassword) { setPwdError('New passwords do not match.'); return; }
    setPwdSaving(true);
    try {
      await authApi.changePassword({ currentPassword, newPassword });
      toast.success('Password updated. Use your new password on next sign in.', 'Security');
      setPwdMsg('Password updated successfully. Use your new password on next sign in.');
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to change password.';
      toast.error(msg, 'Password Error');
      setPwdError(msg);
    } finally {
      setPwdSaving(false);
    }
  }

  return (
    <div className="space-y-6 pb-12 select-none">
      <PageHeader
        title="My Profile & Security"
        description="Manage your account profile, credentials, and organizational role capabilities."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Profile' },
        ]}
      />

      {/* ── Profile Overview Card ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">

          {/* Avatar area */}
          <div className="relative shrink-0 group">
            {currentPhotoSrc ? (
              <img
                src={currentPhotoSrc}
                alt="Profile avatar"
                className="w-20 h-20 rounded-2xl object-cover shadow-md border-2 border-white ring-2 ring-blue-100"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-black text-2xl flex items-center justify-center shadow-md">
                {initials}
              </div>
            )}

            {/* Overlay camera button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="absolute inset-0 rounded-2xl bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
              title="Change photo"
              disabled={photoUploading}
            >
              <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>

            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/jpg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>

          {/* Name / email / roles */}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-bold text-slate-900 truncate">{user?.name || 'Staff Member'}</h2>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                Active Account
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-0.5 truncate">{user?.email}</p>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              {userRoles.map((r) => (
                <span key={r.id || r.code} className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                  {r.name || r.code}
                </span>
              ))}
              <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700">
                Branch: {user?.branch_name || '—'}
              </span>
              <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700">
                Org: {user?.organization_name || '—'}
              </span>
            </div>
          </div>

          {/* Photo action buttons — appear when a new file is staged OR when a photo exists */}
          <div className="flex flex-col gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={photoUploading}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition disabled:opacity-50"
            >
              {currentPhotoSrc ? 'Change Photo' : 'Upload Photo'}
            </button>
            {(photoFile) && (
              <button
                type="button"
                onClick={handlePhotoUpload}
                disabled={photoUploading}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition disabled:opacity-50"
              >
                {photoUploading ? 'Saving…' : 'Save Photo'}
              </button>
            )}
            {user?.profile_photo_url && !photoFile && (
              <button
                type="button"
                onClick={handlePhotoRemove}
                disabled={photoUploading}
                className="px-4 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold transition disabled:opacity-50"
              >
                Remove Photo
              </button>
            )}
          </div>
        </div>

        {/* Photo feedback */}
        {photoMsg && (
          <div className="mt-4 p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold border border-emerald-200">
            {photoMsg}
          </div>
        )}
        {photoError && (
          <div className="mt-4 p-3 rounded-xl bg-rose-50 text-rose-800 text-xs font-semibold border border-rose-200">
            {photoError}
          </div>
        )}
        <p className="mt-3 text-[11px] text-slate-400">
          Accepted: JPEG, PNG, WebP, GIF · Max 5 MB · Hover your photo and click the camera icon to change it.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ── Personal Details ── */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6">
          <div className="border-b border-slate-100 pb-4 mb-5">
            <h3 className="text-base font-bold text-slate-900">Personal Information</h3>
            <p className="text-xs text-slate-500 mt-0.5">Update your basic display information across the pharmacy platform.</p>
          </div>

          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your Full Name"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent transition"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">Email Address</label>
              <input
                type="email"
                value={user?.email || ''}
                disabled
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500 cursor-not-allowed"
              />
              <span className="text-[11px] text-slate-400 mt-1 block">Email addresses are bound to your organisational directory account.</span>
            </div>

            {profileMsg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold border border-emerald-200">{profileMsg}</div>}
            {profileError && <div className="p-3 rounded-xl bg-rose-50 text-rose-800 text-xs font-semibold border border-rose-200">{profileError}</div>}

            <button type="submit" disabled={profileSaving} className="bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl px-5 py-2.5 text-sm shadow-xs transition disabled:opacity-50">
              {profileSaving ? 'Saving…' : 'Save Profile Changes'}
            </button>
          </form>
        </div>

        {/* ── Security ── */}
        <div id="security" className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6">
          <div className="border-b border-slate-100 pb-4 mb-5">
            <h3 className="text-base font-bold text-slate-900">Security & Password</h3>
            <p className="text-xs text-slate-500 mt-0.5">Change your password regularly to secure access to pharmacy clinical & financial data.</p>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">Current Password</label>
              <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="••••••••••••"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent transition" />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">New Password</label>
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 8 characters"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent transition" />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">Confirm New Password</label>
              <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm new password"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent transition" />
            </div>

            {pwdMsg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold border border-emerald-200">{pwdMsg}</div>}
            {pwdError && <div className="p-3 rounded-xl bg-rose-50 text-rose-800 text-xs font-semibold border border-rose-200">{pwdError}</div>}

            <button type="submit" disabled={pwdSaving} className="bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl px-5 py-2.5 text-sm shadow-xs transition disabled:opacity-50">
              {pwdSaving ? 'Updating Password…' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
