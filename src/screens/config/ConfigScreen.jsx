import React, { useState, useEffect } from "react";
import { User, LogOut, Bell, Plus, ChevronRight, Menu } from "lucide-react";
import { DndContext, MouseSensor, TouchSensor, useSensor, useSensors, closestCenter } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, arrayMove, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { supabase } from "../../lib/supabaseClient.js";
import { offlineSupabase } from "../../lib/offlineSupabase.js";
import { styles } from "../../lib/styles.js";
import { TopBar, RootHeader, ConfirmInline, Modal, Footer, FormFooter, PhotoPicker, ToggleField, PickerField, PasswordInput, SegmentedControl, InfoTooltip } from "../../components/Shared.jsx";
import { useImageUpload, resolvePhotoUrl, colorFor, initials, useScrollToTopOnChange } from "../../lib/helpers.jsx";
import { isPushSupported, getCurrentSubscription, enablePush, disablePush } from "../../lib/pushNotifications.js";
import RecurringScreen from "../evencapital/RecurringScreen.jsx";
import TransactionForm, { ManageCategories } from "../evencapital/TransactionForm.jsx";
import { ManageGroups, ManageAccounts, ManageAllAccounts } from "../evencapital/CuentasTab.jsx";
import PeriodSettingsScreen from "../evencapital/PeriodSettingsScreen.jsx";
import DefaultsSettingsScreen from "../evencapital/DefaultsSettingsScreen.jsx";
import PreferencesScreen from "../evencapital/PreferencesScreen.jsx";
import CurrencySettingsScreen from "../evencapital/CurrencySettingsScreen.jsx";

/* =========================================================================
   CONFIG — toggle de 2 secciones (EvenCapital / EvenGroup) + un botón
   de perfil arriba a la derecha (foto, contraseña, cerrar sesión — nada
   más por ahora, así que no amerita ser una sección del toggle).
   ========================================================================= */

export default function ConfigScreen({
  session, invites = [], onAcceptInvite, onRejectInvite, onLogout, refreshProfile, patchSession,
  groups, reloadGroups, onCreateGroup, onOpenGroup, showError, showSuccess, showInfo,
  changingPassword, setChangingPassword, viewingProfile, setViewingProfile,
  evenCapital, onSaveMoneyTransaction, onSaveRecurring, onDeleteRecurring, creatingRecurring, setCreatingRecurring,
  editingRecurring, setEditingRecurring,
  evenCapitalScreen, setEvenCapitalScreen, onOpenEvenGroup, isOnline = true,
}) {
  // Igual que activeTab en EvenlyApp.jsx: en localStorage para que
  // sobreviva a cerrar y reabrir la app, no solo a pasar a segundo plano.
  const [section, setSection] = useState(() => {
    const saved = localStorage.getItem("evenly_configSection");
    return saved === "evencapital" || saved === "evengroup" ? saved : "evencapital";
  });
  useEffect(() => {
    localStorage.setItem("evenly_configSection", section);
  }, [section]);
  useScrollToTopOnChange(section);

  if (creatingRecurring || editingRecurring) {
    return (
      <TransactionForm
        session={session}
        settings={evenCapital.settings}
        groups={evenCapital.groups}
        accounts={evenCapital.accounts}
        categories={evenCapital.categories}
        reloadCategories={evenCapital.reload}
        showError={showError}
        forceRecurringOpen
        hideRemoveRecurring
        editingRecurring={editingRecurring}
        onCancel={() => { setCreatingRecurring(false); setEditingRecurring(null); }}
        onSave={async (tx) => {
          const ok = await onSaveMoneyTransaction(tx);
          if (ok) setCreatingRecurring(false);
        }}
        onSaveRecurring={async (id, payload) => {
          const ok = await onSaveRecurring(id, payload);
          if (ok) setEditingRecurring(null);
        }}
        onDeleteRecurring={async (id) => {
          const ok = await onDeleteRecurring(id);
          if (ok) setEditingRecurring(null);
        }}
      />
    );
  }

  if (evenCapitalScreen === "recurring") {
    return (
      <div style={styles.screen}>
        <TopBar title="Transacciones recurrentes" onBack={() => setEvenCapitalScreen(null)} />
        <div style={styles.form}>
          <RecurringScreen
            accounts={evenCapital.accounts}
            categories={evenCapital.categories}
            recurring={evenCapital.recurring.filter((r) => !r.deleted)}
            onCreateNew={() => setCreatingRecurring(true)}
            onEdit={(r) => setEditingRecurring(r)}
          />
        </div>
      </div>
    );
  }

  if (evenCapitalScreen === "period") {
    return (
      <PeriodSettingsScreen
        session={session}
        settings={evenCapital.settings}
        reload={evenCapital.reload}
        showError={showError}
        showInfo={showInfo}
        onBack={() => setEvenCapitalScreen(null)}
      />
    );
  }

  if (evenCapitalScreen === "defaults") {
    return (
      <DefaultsSettingsScreen
        session={session}
        settings={evenCapital.settings}
        groups={evenCapital.groups}
        accounts={evenCapital.accounts}
        categories={evenCapital.categories}
        reload={evenCapital.reload}
        showError={showError}
        onBack={() => setEvenCapitalScreen(null)}
      />
    );
  }

  if (evenCapitalScreen === "preferences") {
    return (
      <PreferencesScreen
        session={session}
        settings={evenCapital.settings}
        reload={evenCapital.reload}
        showError={showError}
        onBack={() => setEvenCapitalScreen(null)}
      />
    );
  }

  if (evenCapitalScreen === "currency") {
    return (
      <CurrencySettingsScreen
        session={session}
        settings={evenCapital.settings}
        reload={evenCapital.reload}
        showError={showError}
        onBack={() => setEvenCapitalScreen(null)}
      />
    );
  }

  if (evenCapitalScreen === "categoriesIncome" || evenCapitalScreen === "categoriesExpense") {
    return (
      <ManageCategories
        session={session}
        type={evenCapitalScreen === "categoriesIncome" ? "income" : "expense"}
        categories={evenCapital.categories}
        reload={evenCapital.reload}
        showError={showError}
        showInfo={showInfo}
        onBack={() => setEvenCapitalScreen(null)}
      />
    );
  }

  if (evenCapitalScreen === "accountTypes") {
    return (
      <AccountsSettingsScreen
        session={session}
        groups={evenCapital.groups}
        accounts={evenCapital.accounts}
        accountTotals={evenCapital.accountTotals}
        settings={evenCapital.settings}
        slLinks={evenCapital.slLinks}
        onOpenEvenGroup={onOpenEvenGroup}
        reload={evenCapital.reload}
        showError={showError}
        showInfo={showInfo}
        onBack={() => setEvenCapitalScreen(null)}
        isOnline={isOnline}
      />
    );
  }

  if (evenCapitalScreen === "accounts") {
    return (
      <ManageAllAccounts
        session={session}
        groups={evenCapital.groups}
        accounts={evenCapital.accounts}
        accountTotals={evenCapital.accountTotals}
        settings={evenCapital.settings}
        slLinks={evenCapital.slLinks}
        onOpenEvenGroup={onOpenEvenGroup}
        reload={evenCapital.reload}
        showError={showError}
        showInfo={showInfo}
        onBack={() => setEvenCapitalScreen(null)}
        isOnline={isOnline}
      />
    );
  }

  if (changingPassword) {
    return (
      <ChangePasswordScreen
        session={session}
        isOnline={isOnline}
        showError={showError}
        onBack={() => setChangingPassword(false)}
        onSave={async (newPassword) => {
          if (!isOnline) throw new Error("Estás offline, no puedes cambiar la contraseña ahora.");
          const { error } = await supabase.auth.updateUser({ password: newPassword });
          if (error) throw error;
          showSuccess("Contraseña actualizada.");
          setChangingPassword(false);
        }}
      />
    );
  }

  if (viewingProfile) {
    return (
      <ProfileScreen
        session={session}
        isOnline={isOnline}
        showError={showError}
        onBack={() => setViewingProfile(false)}
        onLogout={onLogout}
        onChangePassword={() => setChangingPassword(true)}
        onSave={async ({ photoUrl }) => {
          if (!isOnline) throw new Error("Estás offline, no puedes guardar cambios de perfil ahora.");
          const { error } = await supabase.from("profiles").update({ photo_url: photoUrl }).eq("id", session.userId);
          if (error) throw error;
          await refreshProfile();
        }}
      />
    );
  }

  return (
    <div style={styles.screen}>
      <RootHeader
        title="Configuración"
        right={
          <button style={styles.iconBtnGhost} onClick={() => setViewingProfile(true)} aria-label="Perfil">
            <User size={22} />
          </button>
        }
      />
      <SegmentedControl
        style={{ margin: "12px 20px 4px" }}
        options={[
          { value: "evencapital", label: "EvenCapital" },
          {
            value: "evengroup", label: "EvenGroup",
            badge: invites.length > 0 ? <span style={{ position: "absolute", top: -5, right: -5, width: 12, height: 12, borderRadius: "50%", background: "#C75D3B", border: "2px solid #fff" }} /> : null,
          },
        ]}
        value={section}
        onChange={setSection}
      />

      {section === "evencapital" && (
        <div style={{ ...styles.form, paddingTop: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            <p style={{ ...styles.label, marginBottom: 12 }}>Categorías/Cuentas</p>
            <div style={{ borderRadius: 14, border: "1px solid #ECE3D3", background: "#fff", overflow: "hidden" }}>
              <MenuRow label="Categorías de ingreso" onClick={() => setEvenCapitalScreen("categoriesIncome")} />
              <MenuRow label="Categorías de gasto" onClick={() => setEvenCapitalScreen("categoriesExpense")} />
              <MenuRow label="Grupos de cuentas" onClick={() => setEvenCapitalScreen("accountTypes")} />
              <MenuRow label="Gestor de cuentas" onClick={() => setEvenCapitalScreen("accounts")} last />
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            <p style={{ ...styles.label, marginBottom: 12 }}>Transacciones</p>
            <div style={{ borderRadius: 14, border: "1px solid #ECE3D3", background: "#fff", overflow: "hidden" }}>
              <MenuRow label="Valores por defecto" onClick={() => setEvenCapitalScreen("defaults")} />
              <MenuRow label="Transacciones recurrentes" onClick={() => setEvenCapitalScreen("recurring")} />
              <MenuRow label="Detalles del período" onClick={() => setEvenCapitalScreen("period")} last />
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            <p style={{ ...styles.label, marginBottom: 12 }}>Ajustes</p>
            <div style={{ borderRadius: 14, border: "1px solid #ECE3D3", background: "#fff", overflow: "hidden" }}>
              <MenuRow label="Preferencias" onClick={() => setEvenCapitalScreen("preferences")} />
              <MenuRow label="Ajustes de moneda" onClick={() => setEvenCapitalScreen("currency")} />
              <MenuRow label="Respaldo" badge="Próximamente" last />
            </div>
          </div>
        </div>
      )}

      {section === "evengroup" && (
        <EvenGroupSettings
          session={session}
          groups={groups}
          reloadGroups={reloadGroups}
          onCreateGroup={onCreateGroup}
          onOpenGroup={onOpenGroup}
          showError={showError}
          showSuccess={showSuccess}
          showInfo={showInfo}
          invites={invites}
          onAcceptInvite={onAcceptInvite}
          onRejectInvite={onRejectInvite}
          isOnline={isOnline}
          patchSession={patchSession}
        />
      )}

      {/* Hash corto del commit + fecha/hora de build (GMT+1 fijo, sin DST --
          pedido explícito así, no "hora de España") -- para confirmar a
          simple vista que un deploy se aplicó de verdad. Ver vite.config.js,
          __APP_VERSION__/__APP_BUILD_TIME__. */}
      <p style={{ textAlign: "center", fontSize: 10, color: "#C4B8A0", margin: "16px 0 4px", fontFamily: "system-ui, sans-serif" }}>
        {__APP_VERSION__} {new Date(__APP_BUILD_TIME__).toLocaleString("es-ES", {
          day: "numeric", month: "numeric", year: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Etc/GMT-1",
        })}
      </p>
    </div>
  );
}

// Fila de menú genérica para la lista de EvenCapital en Config — o navega
// (onClick) o muestra un badge "Próximamente" (Respaldo/Apariencia, sin
// construir todavía), nunca las dos cosas.
function MenuRow({ label, onClick, badge, last }) {
  return (
    <button
      style={{
        display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%",
        padding: "12px 14px", background: "none", border: "none", borderBottom: last ? "none" : "1px solid #F0EBE2",
        fontSize: 14, fontFamily: "system-ui, sans-serif", color: badge ? "#A89A87" : "#2B2620",
        cursor: onClick ? "pointer" : "default", textAlign: "left",
      }}
      onClick={onClick}
      disabled={!onClick}
    >
      <span>{label}</span>
      {badge ? (
        <span style={{ fontSize: 11, fontWeight: 600, color: "#A8754A", background: "#F0E6D6", padding: "3px 8px", borderRadius: 20, fontFamily: "system-ui, sans-serif" }}>{badge}</span>
      ) : (
        <ChevronRight size={18} color="#A89A87" />
      )}
    </button>
  );
}

/* =========================================================================
   GESTOR DE CUENTAS (desde Config) — mismo ManageGroups/ManageAccounts que
   usa el tab Cuentas, con su propio ida-y-vuelta grupo → cuentas acá adentro
   (el tab Cuentas guarda ese estado en AppShell porque también lo necesita
   para el botón de "editar" propio; acá alcanza con un estado local).
   ========================================================================= */

function AccountsSettingsScreen({ session, groups, accounts, accountTotals, settings, slLinks, onOpenEvenGroup, reload, showError, showInfo, onBack, isOnline = true }) {
  const [view, setView] = useState({ screen: "groups" });
  useScrollToTopOnChange(view.screen, view.groupId);

  if (view.screen === "accounts") {
    const group = groups.find((g) => g.id === view.groupId);
    if (!group) { setView({ screen: "groups" }); return null; }
    return (
      <ManageAccounts
        session={session}
        group={group}
        groups={groups}
        accounts={accounts}
        accountTotals={accountTotals}
        settings={settings}
        slLinks={slLinks}
        onOpenEvenGroup={onOpenEvenGroup}
        reload={reload}
        showError={showError}
        showInfo={showInfo}
        justCreated={view.justCreated}
        onBack={() => setView({ screen: "groups" })}
        onDeleted={() => setView({ screen: "groups" })}
        isOnline={isOnline}
      />
    );
  }

  return (
    <ManageGroups
      session={session}
      groups={groups}
      accounts={accounts}
      reload={reload}
      showError={showError}
      showInfo={showInfo}
      onBack={onBack}
      onOpenGroup={(groupId, opts) => setView({ screen: "accounts", groupId, justCreated: opts?.justCreated })}
    />
  );
}

/* =========================================================================
   PERFIL — pantalla propia (se llega acá por el ícono de usuario arriba a
   la derecha de Configuración): foto, cambiar contraseña, cerrar sesión.
   ========================================================================= */

function ProfileScreen({ session, onBack, onLogout, onChangePassword, onSave, isOnline = true, showError }) {
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const { previewUrl: photoUrl, pendingFile, removed, handleImageChange: handlePhoto, clear: clearPhoto } = useImageUpload(session.photoUrl || null, setErr);
  const isDirty = !!pendingFile || removed;

  const handleSave = async () => {
    setErr("");
    setSaving(true);
    try {
      const resolvedPhotoUrl = await resolvePhotoUrl({ pendingFile, removed, currentUrl: session.photoUrl });
      await onSave({ photoUrl: resolvedPhotoUrl });
      onBack();
    } catch (e) { setErr(e?.message || "Error al guardar"); setSaving(false); }
  };

  return (
    <div style={styles.screen}>
      <TopBar title="Perfil" onBack={onBack} />
      <div style={styles.form}>
        <PhotoPicker previewUrl={photoUrl} onChange={handlePhoto} onClear={clearPhoto} shape="circle" disabled={!isOnline} onDisabledClick={() => showError("Estás offline, no puedes cambiar la foto ahora.")} />

        <p style={{ ...styles.muted, padding: 0, fontSize: 12 }}>@{session.username}</p>

        <button style={{ ...styles.btnSecondary, opacity: isOnline ? 1 : 0.5 }} onClick={() => { if (!isOnline) { showError("Estás offline, no puedes cambiar la contraseña ahora."); return; } onChangePassword(); }}>
          Cambiar contraseña
        </button>

        {err && <p style={styles.errText}>{err}</p>}
      </div>

      {!isDirty ? (
        <Footer>
          {!showLogoutConfirm ? (
            <button style={{ ...styles.btnDangerOutline, marginTop: 0 }} onClick={() => setShowLogoutConfirm(true)}>
              <LogOut size={14} /> Cerrar sesión
            </button>
          ) : (
            <ConfirmInline
              message="¿Cerrar sesión?"
              confirmLabel={loggingOut ? "Cerrando sesión…" : "Cerrar sesión"}
              confirmDisabled={loggingOut}
              onCancel={() => setShowLogoutConfirm(false)}
              onConfirm={async () => { setLoggingOut(true); await onLogout(); setLoggingOut(false); }}
              style={{ width: "100%", borderRadius: 12, borderTop: "1px solid #EBC9BA" }}
            />
          )}
        </Footer>
      ) : (
        <FormFooter
          onCancel={onBack}
          onConfirm={handleSave}
          confirmLabel={saving ? "Guardando…" : "Guardar"}
          confirmDisabled={saving || !isOnline}
        />
      )}
    </div>
  );
}

/* =========================================================================
   CAMBIAR CONTRASEÑA
   ========================================================================= */

function ChangePasswordScreen({ session, onBack, onSave, isOnline = true, showError }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwVisible, setPwVisible] = useState(false);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState({});
  const touch = (field) => setTouched((t) => ({ ...t, [field]: true }));

  const canSave = !!currentPassword && newPassword.length >= 4 && newPassword === confirmPassword && newPassword !== currentPassword;

  const handleSave = async () => {
    if (saving) return;
    setErr("");
    if (!canSave) { setTouched({ currentPassword: true, newPassword: true, confirmPassword: true }); return; }
    if (!isOnline) { showError("Estás offline, no puedes cambiar la contraseña ahora."); return; }
    setSaving(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: session.email, password: currentPassword });
      if (error) throw new Error("La contraseña actual es incorrecta.");
      await onSave(newPassword);
    } catch (e) { setErr(e?.message || "Error al guardar"); setSaving(false); }
  };

  return (
    <div style={styles.screen}>
      <TopBar title="Cambiar contraseña" onBack={onBack} />
      <div style={styles.form}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 40, borderBottom: "1px solid #ECE3D3", fontFamily: "system-ui, sans-serif" }}>
          <span style={{ flexShrink: 0, whiteSpace: "nowrap", fontSize: 13, color: "#6B6355" }}>
            Contraseña actual<span style={{ color: "#B0473A" }}>*</span>
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <PasswordInput
              className="row-input"
              style={{ width: "100%", textAlign: "right", fontSize: 13.5, fontFamily: "system-ui, sans-serif", border: "none", background: "transparent", padding: 0, color: "#2B2620" }}
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              onBlur={() => touch("currentPassword")}
              placeholder="Contraseña actual"
            />
          </div>
        </div>
        {touched.currentPassword && !currentPassword && (
          <p style={{ margin: "-8px 0 0", fontSize: 12, fontFamily: "system-ui, sans-serif", color: "#B0473A" }}>Este campo es obligatorio.</p>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 40, borderBottom: "1px solid #ECE3D3", fontFamily: "system-ui, sans-serif" }}>
          <span style={{ flexShrink: 0, whiteSpace: "nowrap", fontSize: 13, color: "#6B6355" }}>
            Nueva contraseña<span style={{ color: "#B0473A" }}>*</span>
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <PasswordInput
              className="row-input"
              style={{ width: "100%", textAlign: "right", fontSize: 13.5, fontFamily: "system-ui, sans-serif", border: "none", background: "transparent", padding: 0, color: "#2B2620" }}
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              onBlur={() => touch("newPassword")}
              placeholder="Nueva contraseña"
              visible={pwVisible}
              onToggleVisible={() => setPwVisible(v => !v)}
            />
          </div>
        </div>
        {touched.newPassword && (newPassword.length < 4 ? (
          <p style={{ margin: "-8px 0 0", fontSize: 12, fontFamily: "system-ui, sans-serif", color: "#B0473A" }}>Debe tener al menos 4 caracteres.</p>
        ) : (newPassword === currentPassword && currentPassword) ? (
          <p style={{ margin: "-8px 0 0", fontSize: 12, fontFamily: "system-ui, sans-serif", color: "#B0473A" }}>Debe ser diferente a la actual.</p>
        ) : null)}

        <div style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 40, borderBottom: "1px solid #ECE3D3", fontFamily: "system-ui, sans-serif" }}>
          <span style={{ flexShrink: 0, whiteSpace: "nowrap", fontSize: 13, color: "#6B6355" }}>
            Confirmar nueva contraseña<span style={{ color: "#B0473A" }}>*</span>
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <PasswordInput
              className="row-input"
              style={{ width: "100%", textAlign: "right", fontSize: 13.5, fontFamily: "system-ui, sans-serif", border: "none", background: "transparent", padding: 0, color: "#2B2620" }}
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              onBlur={() => touch("confirmPassword")}
              placeholder="Confirmar nueva contraseña"
              visible={pwVisible}
              onToggleVisible={() => setPwVisible(v => !v)}
            />
          </div>
        </div>
        {touched.confirmPassword && (!confirmPassword ? (
          <p style={{ margin: "-8px 0 0", fontSize: 12, fontFamily: "system-ui, sans-serif", color: "#B0473A" }}>Este campo es obligatorio.</p>
        ) : newPassword !== confirmPassword ? (
          <p style={{ margin: "-8px 0 0", fontSize: 12, fontFamily: "system-ui, sans-serif", color: "#B0473A" }}>Las contraseñas no coinciden.</p>
        ) : null)}

        {err && <p style={styles.errText}>{err}</p>}
      </div>
      <FormFooter
        onCancel={onBack}
        onConfirm={handleSave}
        confirmLabel={saving ? "Actualizando…" : "Actualizar contraseña"}
        confirmDisabled={saving || !isOnline}
      />
    </div>
  );
}

/* =========================================================================
   EVENGROUP (toggle on/off, invitaciones, nombre visible, grupo por
   defecto, tus grupos)
   ========================================================================= */

function EvenGroupSettings({ session, groups, reloadGroups, onCreateGroup, onOpenGroup, patchSession, showError, showSuccess, showInfo, invites, onAcceptInvite, onRejectInvite, isOnline = true }) {
  const [displayName, setDisplayName] = useState(session.displayName || "");
  const [savingName, setSavingName] = useState(false);
  const [togglingEnabled, setTogglingEnabled] = useState(false);
  const [savingDefault, setSavingDefault] = useState(false);
  // null mientras se resuelve (evita que el toggle parpadee en "apagado" un
  // instante antes de saber si este dispositivo ya tenía una suscripción).
  const [pushEnabled, setPushEnabled] = useState(null);
  const [togglingPush, setTogglingPush] = useState(false);
  // Antes de gastar el único diálogo nativo del navegador, un aviso propio
  // explicando para qué es -- si igual eligen "No permitir" ahí, no hay
  // forma de volver a preguntar (ni en iOS ni en el resto), así que mejor
  // no sorprender a nadie. Pedido de Nicolas 2026-11-05.
  const [confirmingPushPrompt, setConfirmingPushPrompt] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getCurrentSubscription().then((sub) => { if (!cancelled) setPushEnabled(!!sub); }).catch(() => { if (!cancelled) setPushEnabled(false); });
    return () => { cancelled = true; };
  }, []);
  // { id: invite.inviteId, action: "accept" | "reject" } — para saber cuál
  // de los 2 botones de ESA fila puntual mostrar como en curso (aceptar y
  // rechazar son mutuamente excluyentes para una misma invitación).
  const [processingInvite, setProcessingInvite] = useState(null);
  const nameDirty = displayName.trim() !== (session.displayName || "");
  // Con un solo grupo no hay nada que elegir -- queda fijo como el único
  // candidato posible, el campo se bloquea en vez de dejar "elegir" algo
  // que de todas formas no tiene otra opción.
  const onlyGroupId = (groups || []).length === 1 ? groups[0].id : null;

  // Orden local de "tus grupos" (dnd-kit necesita el array de ids ya en el
  // orden visible). Se resincroniza con `groups` cada vez que cambian desde
  // afuera (crear/aceptar invitación, y el reloadGroups() de más abajo).
  const [groupOrder, setGroupOrder] = useState(() => (groups || []).map((g) => g.id));
  useEffect(() => {
    setGroupOrder((groups || []).map((g) => g.id));
  }, [groups]);

  // MouseSensor + TouchSensor en vez de PointerSensor — ver comentario en
  // EvenGroupTab.jsx (mismo fix, mismo bug de touch en iOS Safari).
  const dndSensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
  );
  // Estas 4 son offline-capaces: son filas que solo vos tocás (tu propio
  // perfil, o tu propio `sort_order` dentro de group_members) — no tienen el
  // riesgo de que otro miembro esté escribiendo lo mismo al mismo tiempo,
  // mismo argumento que ya justifica que EvenCapital sea offline completo.
  // Pasan por offlineSupabase (escribe directo con señal, encola sin ella) y
  // reflejan el cambio al toque en `session` vía patchSession, sin esperar
  // una vuelta de red (fetchProfile) que offline nunca llegaría.
  const handleGroupDragEnd = async ({ active, over }) => {
    if (!over || active.id === over.id) return;
    const oldIndex = groupOrder.indexOf(active.id);
    const newIndex = groupOrder.indexOf(over.id);
    const newOrder = arrayMove(groupOrder, oldIndex, newIndex);
    setGroupOrder(newOrder);
    try {
      const results = await Promise.all(newOrder.map((groupId, i) => {
        const g = groups.find((x) => x.id === groupId);
        const memberId = g.members.find((m) => m.linkedUserId === session.userId)?.id;
        return offlineSupabase.from("group_members").update({ sort_order: i }).eq("id", memberId);
      }));
      const failed = results.find((r) => r.error);
      if (failed) throw failed.error;
      // Sin señal, reloadGroups() traería el cache viejo (sin este reorden
      // todavía) y pisaría el orden optimista que ya se ve bien -- se deja
      // tal cual hasta el próximo sync real, que va a traer esto ya confirmado.
      if (isOnline) await reloadGroups();
    } catch (e) {
      showError(`No se pudo guardar el orden: ${e?.message || e}`);
      await reloadGroups();
    }
  };

  const handleSaveName = async () => {
    if (!displayName.trim()) return showError("El nombre no puede estar vacío.");
    setSavingName(true);
    try {
      const { error } = await offlineSupabase.from("profiles").update({ display_name: displayName.trim() }).eq("id", session.userId);
      if (error) throw error;
      patchSession({ displayName: displayName.trim() });
      showSuccess(isOnline ? "Nombre actualizado." : "Nombre actualizado. Se sube solo apenas vuelva la señal.");
    } catch (e) { showError(`No se pudo guardar: ${e?.message || e}`); } finally { setSavingName(false); }
  };

  const toggleEnabled = async () => {
    setTogglingEnabled(true);
    try {
      const nextValue = !session.evenGroupEnabled;
      const { error } = await offlineSupabase.from("profiles").update({ split_ledger_enabled: nextValue }).eq("id", session.userId);
      if (error) throw error;
      patchSession({ evenGroupEnabled: nextValue });
    } catch (e) { showError(`No se pudo actualizar: ${e?.message || e}`); } finally { setTogglingEnabled(false); }
  };

  // A diferencia del resto de esta pantalla, no pasa por offlineSupabase: no
  // tiene sentido encolar "activar notificaciones" sin señal -- pedir el
  // permiso y suscribirse al push ya requieren red de por sí.
  const handleTogglePush = async (next) => {
    if (!isOnline) { showError("Estás offline, no puedes cambiar esto ahora."); return; }
    setTogglingPush(true);
    try {
      if (next) {
        await enablePush(session.userId);
        setPushEnabled(true);
      } else {
        await disablePush(session.userId);
        setPushEnabled(false);
      }
    } catch (e) { showError(e?.message || "No se pudo actualizar."); } finally { setTogglingPush(false); }
  };

  // Apagar no necesita aviso previo (no dispara ningún permiso nativo) --
  // solo prender pasa primero por la explicación propia, ver
  // confirmingPushPrompt.
  const onTogglePushChange = (next) => {
    if (!next) { handleTogglePush(false); return; }
    setConfirmingPushPrompt(true);
  };

  const handleDefaultGroupChange = async (e) => {
    const value = e.target.value || null;
    setSavingDefault(true);
    try {
      const { error } = await offlineSupabase.from("profiles").update({ default_group_id: value }).eq("id", session.userId);
      if (error) throw error;
      patchSession({ defaultGroupId: value });
      showInfo(isOnline ? "Guardado." : "Guardado. Se sube solo apenas vuelva la señal.");
    } catch (e) { showError(`No se pudo actualizar: ${e?.message || e}`); } finally { setSavingDefault(false); }
  };

  // Tiene que repetirse en `disabled` (no solo en `blockedReason`) -- el
  // texto de bloqueo de ToggleField solo se muestra cuando el campo
  // también está `disabled` (ver Shared.jsx), si no quedaba el switch
  // clickeable pero sin ninguna explicación de por qué nunca prende.
  const permissionDenied = typeof Notification !== "undefined" && Notification.permission === "denied";

  return (
    <div style={styles.form}>
      <ToggleField
        label="EvenGroup"
        description="Activar la sección de EvenGroup"
        checked={session.evenGroupEnabled}
        onChange={toggleEnabled}
        disabled={togglingEnabled}
      />

      <ToggleField
        label="Notificaciones de EvenGroup"
        description="Te avisamos cuando alguien agrega un gasto nuevo en el que participas, en cualquiera de tus grupos."
        checked={!!pushEnabled}
        onChange={onTogglePushChange}
        disabled={togglingPush || pushEnabled === null || !isPushSupported() || permissionDenied}
        blockedReason={
          permissionDenied ? "Notificaciones apagadas. Para activarlas, entra a Ajustes del iPhone → Evenly → Notificaciones."
          : !isPushSupported() ? "Instala la app a tu pantalla de inicio para poder usar notificaciones.\n\nEn Safari: toca el ícono de compartir y elige \"Agregar a pantalla de inicio\"."
          : undefined
        }
      />
      {confirmingPushPrompt && (
        <Modal title="Activar notificaciones" onClose={() => setConfirmingPushPrompt(false)}>
          <p style={{ margin: "0 0 14px", fontSize: 14, fontFamily: "system-ui, sans-serif", color: "#6B6355" }}>
            A continuación te va a aparecer el permiso de notificaciones. Acéptalo para que funcione.
            <br /><br />
            Si eliges no permitir, no podremos volver a preguntarte: tendrías que activarlo después a mano desde Ajustes.
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button style={{ ...styles.btnGhostSmall, flex: 1, justifyContent: "center" }} onClick={() => setConfirmingPushPrompt(false)}>Cancelar</button>
            <button
              style={{ ...styles.btnPrimarySmall, flex: 1, justifyContent: "center" }}
              onClick={() => { setConfirmingPushPrompt(false); handleTogglePush(true); }}
            >
              Continuar
            </button>
          </div>
        </Modal>
      )}

      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 40, borderBottom: "1px solid #ECE3D3", fontFamily: "system-ui, sans-serif" }}>
          <span style={{ flexShrink: 0, whiteSpace: "nowrap", fontSize: 13, color: "#6B6355" }}>Nombre visible</span>
          <input
            className="row-input"
            style={{ flex: 1, minWidth: 0, textAlign: "right", fontSize: 13.5, fontFamily: "system-ui, sans-serif", border: "none", background: "transparent", padding: 0, color: "#2B2620" }}
            value={displayName}
            onChange={e => setDisplayName(e.target.value)}
            placeholder="Tu nombre"
          />
        </div>
        {nameDirty && (
          <ConfirmInline
            danger={false}
            confirmLabel={savingName ? "Guardando…" : "Guardar"}
            confirmDisabled={savingName}
            onCancel={() => setDisplayName(session.displayName || "")}
            onConfirm={handleSaveName}
            style={{ borderRadius: 12, borderTop: "1px solid #EBC9BA" }}
          />
        )}
      </div>

      <PickerField
        rowLabel="Grupo por defecto"
        info='El botón de "+" en EvenGroup crea el gasto directo en este grupo.'
        value={onlyGroupId || session.defaultGroupId || ""}
        onChange={(v) => handleDefaultGroupChange({ target: { value: v } })}
        onClear={() => handleDefaultGroupChange({ target: { value: "" } })}
        placeholder="Ninguno"
        title="Elige un grupo por defecto"
        disabled={savingDefault || !!onlyGroupId}
        blockedReason={onlyGroupId ? "Solo tienes un grupo, así que ese queda fijo como por defecto." : undefined}
        groups={[{ label: null, items: (groups || []).map((g) => ({ value: g.id, label: g.name })) }]}
      />

      {/* Invitaciones + lista de grupos en una sola columna (mismo gap:6 en
          toda ella) -- antes eran 2 divs de nivel superior separados, que
          se veían con el gap grande de styles.form entre ellos en vez del
          mismo ritmo que el resto de esta lista. */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <p style={styles.label}>Tus grupos ({(groups || []).length})</p>

        {/* Invitaciones pendientes */}
        <div style={{ borderRadius: 14, border: "1px solid #ECE3D3", background: "#fff", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: invites.length ? "1px solid #F0EBE2" : "none" }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 700, fontFamily: "system-ui, sans-serif", color: "#544A3C", display: "flex", alignItems: "center", gap: 8 }}>
              <Bell size={15} /> Invitaciones ({invites.length})
            </p>
            <InfoTooltip text="Acá van a aparecer las invitaciones cuando alguien te invite a participar en un grupo." />
          </div>
          {invites.map((inv) => (
            <div key={inv.inviteId} style={{ padding: "10px 16px", borderBottom: "1px solid #F0EBE2", display: "flex", flexDirection: "column", gap: 6 }}>
              <p style={{ margin: 0, fontSize: 13.5, fontFamily: "system-ui, sans-serif" }}>
                <strong>{inv.fromUsername}</strong> te invitó a <strong>{inv.groupName}</strong> como <strong>{inv.memberName}</strong>
              </p>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  style={{ ...styles.btnGhostSmall, opacity: processingInvite ? 0.5 : 1 }}
                  disabled={!!processingInvite}
                  onClick={async () => {
                    setProcessingInvite({ id: inv.inviteId, action: "reject" });
                    await onRejectInvite(inv);
                    setProcessingInvite(null);
                  }}
                >
                  {processingInvite?.id === inv.inviteId && processingInvite.action === "reject" ? "Rechazando…" : "Rechazar"}
                </button>
                <button
                  style={{ ...styles.btnDangerSmall, background: "#3B6E62", opacity: (isOnline && !processingInvite) ? 1 : 0.5 }}
                  disabled={!!processingInvite}
                  onClick={async () => {
                    setProcessingInvite({ id: inv.inviteId, action: "accept" });
                    await onAcceptInvite(inv);
                    setProcessingInvite(null);
                  }}
                >
                  {processingInvite?.id === inv.inviteId && processingInvite.action === "accept" ? "Aceptando…" : "Aceptar"}
                </button>
              </div>
            </div>
          ))}
        </div>

        <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleGroupDragEnd}>
          <SortableContext items={groupOrder} strategy={verticalListSortingStrategy}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {groupOrder.map((groupId) => {
                const g = groups.find((x) => x.id === groupId);
                if (!g) return null;
                return <SortableGroupRow key={g.id} group={g} onOpen={() => onOpenGroup(g.id)} draggable={groupOrder.length > 1} />;
              })}
            </div>
          </SortableContext>
        </DndContext>
      </div>
      <button
        style={{ ...styles.btnDashed, opacity: isOnline ? 1 : 0.5 }}
        onClick={() => { if (!isOnline) { showError("Estás offline, no puedes crear un grupo ahora."); return; } onCreateGroup(); }}
      >
        <Plus size={16} /> Crear grupo
      </button>
    </div>
  );
}

// Una fila arrastrable de "tus grupos" (mismo mecanismo — dnd-kit — que las
// categorías de EditGroup, y mismo ícono de agarre: 3 líneas horizontales).
function SortableGroupRow({ group, onOpen, draggable }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: group.id, disabled: !draggable });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <div ref={setNodeRef} style={{ ...style, ...styles.shareRow, gap: 4, padding: "10px 14px" }}>
      {/* Sin ícono de arrastrar si hay un solo ítem — no hay con qué reordenar.
          Lista aislada en su propia pantalla, así que sin draggable tampoco
          se reserva el espacio: sacarlo del todo, no solo ocultar el ícono. */}
      {draggable && (
        <span
          {...attributes}
          {...listeners}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            alignSelf: "stretch",
            width: 28,
            color: "#C9BBA0",
            cursor: "grab",
            touchAction: "none",
          }}
        >
          <Menu size={18} />
        </span>
      )}
      <button style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0, background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left", font: "inherit", color: "inherit" }} onClick={onOpen}>
        <span style={{ ...styles.avatar, background: colorFor(group.id) }}>{initials(group.name)}</span>
        <span style={{ flex: 1, minWidth: 0 }}>{group.name}</span>
        <ChevronRight size={18} color="#A89A87" />
      </button>
    </div>
  );
}
