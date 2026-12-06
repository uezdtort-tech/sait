"use client";

/**
 * ProfileSettings — единый компонент настроек профиля для всех ролей (v2.0, strict typed, TanStack mutations).
 *
 * Включает:
 *   - редактирование базовых данных (имя, аватар, телефон) — useUpdateProfile + useUploadAvatar
 *   - смену пароля — useChangePassword
 *   - адреса доставки — useCreateAddress + useDeleteAddress
 *   - удаление аккаунта — useDeleteAccount
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/lib/store";
import { serverLogout, csrfFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import type { LucideIcon } from "lucide-react";
import {
  User as UserIcon, MapPin, Lock, Bell, Trash2,
  Camera, Save, AlertTriangle, KeyRound, Mail,
} from "lucide-react";
import { toast } from "sonner";
import { TfaSettings } from "@/components/dashboard/tfa-settings";
import { TelegramLinkCard } from "@/components/dashboard/telegram-link-card";
import {
  useUpdateProfile, useCreateAddress, useDeleteAddress,
  useChangePassword, useDeleteAccount, useUploadAvatar,
} from "@/lib/use-dashboard-data";
import { FavoriteCitiesCard } from "@/components/dashboard/favorite-cities-card";
import { AddressSuggestInput, type AddressSuggestion } from "@/components/marketplace/address-suggest-input";

// ==================== Types ====================
interface AddressItem {
  id: string;
  text: string;
}

interface NotificationPrefs {
  email: boolean;
  push: boolean;
  telegram: boolean;
  sms: boolean;
}

interface ProfileSettingsProps {
  /** Optional override for user (defaults to useAppStore user) */
  user?: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    avatar?: string;
    bio?: string;
    addresses?: AddressItem[];
    tfaEnabled?: boolean;
  };
  /** Override logout function */
  onLogout?: () => void;
  /** Override open auth modal */
  onOpenAuth?: () => void;
}

// ==================== Component ====================
export function ProfileSettings({ user: userProp, onLogout, onOpenAuth }: ProfileSettingsProps): React.JSX.Element {
  const router = useRouter();
  const storeUser = useAppStore((s) => s.user);
  const storeLogout = useAppStore((s) => s.logout);
  const storeSetAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const storeUserCity = useAppStore((s) => s.userCity);
  const storeSetUserCity = useAppStore((s) => s.setUserCity);

  const user = userProp || (storeUser as unknown as ProfileSettingsProps["user"]);
  const setAuthModalOpen = onOpenAuth || storeSetAuthModalOpen;

  // Единый logout: сервер чистит httpOnly cookies (cd_session/cd_refresh) +
  // sessionStorage cd_access_token, затем сбрасываем store и редиректим на главную.
  const handleLogout = React.useCallback(async (): Promise<void> => {
    await serverLogout();
    storeLogout();
    router.push("/");
    router.refresh();
  }, [storeLogout, router]);
  const logout = onLogout || handleLogout;

  // Mutations
  const updateProfile = useUpdateProfile();
  const createAddress = useCreateAddress();
  const deleteAddress = useDeleteAddress();
  const changePassword = useChangePassword();
  const deleteAccount = useDeleteAccount();
  const uploadAvatar = useUploadAvatar();

  // Локальное состояние формы
  const [name, setName] = React.useState(user?.name || "");
  const [phone, setPhone] = React.useState(user?.phone || "");
  const [bio, setBio] = React.useState((user as { bio?: string })?.bio || "");
  const [avatar, setAvatar] = React.useState(user?.avatar || "");

  // Адреса (для CUSTOMER)
  const [addresses, setAddresses] = React.useState<AddressItem[]>(
    (user as { addresses?: AddressItem[] })?.addresses || []
  );
  const [newAddress, setNewAddress] = React.useState("");
  // Координаты выбранной подсказки DaData (точная доставка — lat/lng в таблицу addresses)
  const newAddressCoordsRef = React.useRef<{ lat?: number; lng?: number }>({});

  // Уведомления
  const [notifications, setNotifications] = React.useState<NotificationPrefs>({
    email: true,
    push: false,
    telegram: false,
    sms: false,
  });

  // Смена пароля
  const [oldPassword, setOldPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");

  // Наличие локального пароля: OAuth-аккаунты (password_hash IS NULL) не могут
  // «сменить» пароль — им отправляем ссылку «задать пароль» через тот же
  // forgot-password флоу. Флаг читается из GET /api/profile (hasPassword,
  // сервер никогда не отдаёт сам хэш). null = ещё загружается.
  const [hasPassword, setHasPassword] = React.useState<boolean | null>(null);
  const [resetLinkSending, setResetLinkSending] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    (async (): Promise<void> => {
      try {
        const res = await csrfFetch("/api/profile");
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { profile?: { hasPassword?: boolean } };
        if (!cancelled) setHasPassword(data.profile?.hasPassword !== false);
      } catch {
        if (!cancelled) setHasPassword(true); // fail-safe: показываем обычную форму
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Отправить письмо со ссылкой восстановления (для «Забыли текущий пароль?»
   * и для «Задать пароль» у OAuth-аккаунтов). В dev без SMTP API вернёт
   * devResetLink — открываем сразу.
   */
  const handleSendResetLink = async (): Promise<void> => {
    if (!user?.email) return;
    setResetLinkSending(true);
    try {
      const res = await csrfFetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user.email }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        message?: string;
        devResetLink?: string;
        error?: string;
      };
      if (!res.ok || (!data.success && data.error)) {
        toast.error("Не удалось отправить письмо", {
          description: data.error || "Попробуйте позже.",
        });
        return;
      }
      toast.success("Запрос отправлен", {
        description: data.message || "Проверьте почтовый ящик.",
      });
      if (data.devResetLink) {
        toast.info("Dev-ссылка для сброса", {
          description: "SMTP не настроен — открываем ссылку напрямую.",
          duration: 8000,
          action: {
            label: "Открыть",
            onClick: () => window.location.assign(data.devResetLink as string),
          },
        });
      }
    } catch {
      toast.error("Сервер недоступен. Попробуйте ещё раз.");
    } finally {
      setResetLinkSending(false);
    }
  };

  // Удаление аккаунта
  const [deleteConfirm, setDeleteConfirm] = React.useState("");

  if (!user) {
    return (
      <div className="container mx-auto px-4 py-20 text-center">
        <Button onClick={() => setAuthModalOpen(true)}>Войти</Button>
      </div>
    );
  }

  const handleSaveProfile = (): void => {
    updateProfile.mutate({ name, phone, bio, avatar });
  };

  const handleChangePassword = (): void => {
    if (newPassword !== confirmPassword) {
      toast.error("Пароли не совпадают");
      return;
    }
    if (newPassword.length < 8) {
      toast.error("Пароль должен быть не менее 8 символов");
      return;
    }
    changePassword.mutate({ oldPassword, newPassword });
    setOldPassword("");
    setNewPassword("");
    setConfirmPassword("");
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Файл слишком большой (макс. 5 МБ)");
      return;
    }
    // Optimistic preview
    const reader = new FileReader();
    reader.onload = () => setAvatar(reader.result as string);
    reader.readAsDataURL(file);
    // Real upload through mutation
    uploadAvatar.mutate(file);
  };

  const handleAddAddress = (): void => {
    if (!newAddress.trim()) return;
    const coords = newAddressCoordsRef.current;
    // Optimistic add
    const tempId = Date.now().toString();
    setAddresses([...addresses, { id: tempId, text: newAddress }]);
    // Real create (с координатами DaData, если адрес выбран из подсказок)
    createAddress.mutate(
      { text: newAddress, ...(coords.lat !== undefined && coords.lng !== undefined ? { lat: coords.lat, lng: coords.lng } : {}) },
      {
        onSuccess: (data: { id?: string }) => {
          if (data.id) {
            setAddresses((prev) =>
              prev.map((a) => (a.id === tempId ? { ...a, id: data.id as string } : a))
            );
          }
        },
        onError: () => {
          setAddresses((prev) => prev.filter((a) => a.id !== tempId));
        },
      }
    );
    setNewAddress("");
    newAddressCoordsRef.current = {};
  };

  const handleRemoveAddress = (id: string): void => {
    // Optimistic remove
    const prev = addresses;
    setAddresses(addresses.filter((a) => a.id !== id));
    deleteAddress.mutate(id, {
      onError: () => {
        setAddresses(prev);
      },
    });
  };

  const handleDeleteAccount = (): void => {
    if (deleteConfirm !== user.email) {
      toast.error("Введите ваш email для подтверждения");
      return;
    }
    deleteAccount.mutate(user.email);
  };

  const isSaving = updateProfile.isPending || uploadAvatar.isPending;

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">Настройки профиля</h1>

      {/* Базовая информация */}
      <Card className="p-5 space-y-4">
        <h3 className="font-semibold flex items-center gap-2">
          <UserIcon className="h-5 w-5 text-primary" />
          Базовая информация
        </h3>
        <Separator />
        <div className="flex items-start gap-4">
          <div className="relative">
            <Avatar className="h-20 w-20">
              <AvatarImage src={avatar} alt={name} />
              <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            <label className="absolute -bottom-1 -right-1 cursor-pointer">
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarUpload}
                disabled={uploadAvatar.isPending}
              />
              <div className={`w-8 h-8 rounded-full bg-primary flex items-center justify-center text-white shadow-lg ${uploadAvatar.isPending ? "opacity-50" : ""}`}>
                <Camera className="h-4 w-4" />
              </div>
            </label>
          </div>
          <div className="flex-1 space-y-3">
            <div>
              <Label htmlFor="name">Имя</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Как вас зовут"
              />
            </div>
            <div>
              <Label htmlFor="phone">Телефон</Label>
              <Input
                id="phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+7 (000) 000-00-00"
              />
            </div>
          </div>
        </div>
        <div>
          <Label htmlFor="bio">О себе</Label>
          <Textarea
            id="bio"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Расскажите немного о себе"
            rows={3}
          />
        </div>
        <Button onClick={handleSaveProfile} disabled={isSaving}>
          <Save className="h-4 w-4 mr-2" />
          {isSaving ? "Сохранение..." : "Сохранить"}
        </Button>
      </Card>

      {/* Мои локации (для CUSTOMER): избранные города — заказ в своей и
          выбранных локациях (указание владельца, 2026-12) */}
      {user && (
        <FavoriteCitiesCard
          primaryCity={(user as { city?: string })?.city ?? storeUserCity}
          onPrimaryCityChange={(city) => {
            storeSetUserCity(city);
            if (user) {
              (user as { city?: string }).city = city;
            }
          }}
        />
      )}

      {/* Адреса доставки (для CUSTOMER) */}
      <Card className="p-5 space-y-4">
        <h3 className="font-semibold flex items-center gap-2">
          <MapPin className="h-5 w-5 text-primary" />
          Адреса доставки
        </h3>
        <Separator />
        <div className="space-y-2">
          {addresses.length === 0 ? (
            <p className="text-sm text-muted-foreground">Адресов пока нет</p>
          ) : (
            addresses.map((addr) => (
              <div
                key={addr.id}
                className="flex items-center gap-2 p-3 border border-border rounded"
              >
                <MapPin className="h-4 w-4 text-muted-foreground" />
                <span className="flex-1 text-sm">{addr.text}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemoveAddress(addr.id)}
                  disabled={deleteAddress.isPending}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))
          )}
        </div>
        <div className="flex gap-2">
          <AddressSuggestInput
            value={newAddress}
            onChange={(v) => {
              setNewAddress(v);
              newAddressCoordsRef.current = {}; // ручной ввод — сброс координат
            }}
            onPick={(s: AddressSuggestion) => {
              newAddressCoordsRef.current = { lat: s.lat, lng: s.lng };
            }}
            placeholder="Введите новый адрес — DaData подскажет точный"
            className="flex-1"
            disabled={createAddress.isPending}
          />
          <Button onClick={handleAddAddress} disabled={createAddress.isPending}>
            {createAddress.isPending ? "..." : "Добавить"}
          </Button>
        </div>
      </Card>

      {/* Пароль: смена (есть пароль) / установка (OAuth без пароля) */}
      <Card className="p-5 space-y-4">
        <h3 className="font-semibold flex items-center gap-2">
          <Lock className="h-5 w-5 text-primary" />
          {hasPassword === false ? "Пароль не задан" : "Смена пароля"}
        </h3>
        <Separator />

        {hasPassword === null ? (
          <p className="text-sm text-muted-foreground">Загрузка настроек безопасности…</p>
        ) : hasPassword === false ? (
          /* OAuth-аккаунт: пароля нет — форма смены с «текущим паролем»
             заведомо вернёт 409. Предлагаем установить пароль через
             одноразовую ссылку на свой email. */
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Ваш аккаунт создан через внешнюю учётную запись (Яндекс / VK /
              Google), и пароль для входа по email ещё не задан. Мы отправим на
              <span className="font-medium text-foreground"> {user.email} </span>
              одноразовую ссылку (60 минут), по которой вы зададите пароль.
            </p>
            <Button
              onClick={handleSendResetLink}
              disabled={resetLinkSending}
              variant="outline"
            >
              {resetLinkSending ? (
                "Отправка..."
              ) : (
                <>
                  <Mail className="h-4 w-4 mr-2" />
                  Отправить ссылку для установки пароля
                </>
              )}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <Label htmlFor="oldPassword">Текущий пароль</Label>
              <Input
                id="oldPassword"
                type="password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            <div>
              <Label htmlFor="newPassword">Новый пароль</Label>
              <Input
                id="newPassword"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Минимум 8 символов"
              />
            </div>
            <div>
              <Label htmlFor="confirmPassword">Повторите новый пароль</Label>
              <Input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <Button
                onClick={handleChangePassword}
                variant="outline"
                disabled={changePassword.isPending}
              >
                {changePassword.isPending ? "Изменение..." : "Изменить пароль"}
              </Button>
              {/* Забыл текущий пароль → тот же флоу восстановления, что и с
                  экрана входа; сессия при этом сохраняется */}
              <button
                type="button"
                onClick={handleSendResetLink}
                disabled={resetLinkSending}
                className="text-sm text-muted-foreground hover:text-primary underline-offset-2 hover:underline transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {resetLinkSending ? "Отправка..." : "Забыли текущий пароль?"}
              </button>
            </div>
          </div>
        )}
      </Card>

      {/* 2FA — A-20 (аудит 2026-12-02): раньше была мёртвая кнопка
          toast.info("Откройте TFASettings"). Теперь полноценный TfaSettings
          (POST /api/auth/2fa/setup|verify|disable) встроен прямо сюда —
          во всех кабинетах, где рендерится ProfileSettings. */}
      <TfaSettings />

      {/* Привязка Telegram (миграция 0096): одноразовый код + /link в боте —
          после привязки уведомления о заказах уходят в Telegram (deliverTelegram). */}
      <TelegramLinkCard />

      {/* Уведомления */}
      <Card className="p-5 space-y-4">
        <h3 className="font-semibold flex items-center gap-2">
          <Bell className="h-5 w-5 text-primary" />
          Уведомления
        </h3>
        <Separator />
        <div className="space-y-2">
          {([
            { key: "email" as const, label: "Email-уведомления" },
            { key: "push" as const, label: "Push-уведомления (браузер)" },
            { key: "telegram" as const, label: "Telegram-уведомления" },
            { key: "sms" as const, label: "SMS-уведомления (платно)" },
          ] as { key: keyof NotificationPrefs; label: string }[]).map(({ key, label }) => (
            <label
              key={key}
              className="flex items-center gap-3 cursor-pointer p-2 hover:bg-accent rounded"
            >
              <input
                type="checkbox"
                checked={notifications[key]}
                onChange={(e) =>
                  setNotifications({
                    ...notifications,
                    [key]: e.target.checked,
                  })
                }
                className="w-4 h-4"
              />
              <span className="text-sm">{label}</span>
            </label>
          ))}
        </div>
      </Card>

      {/* Опасная зона: удаление аккаунта */}
      <Card className="p-5 space-y-4 border-destructive">
        <h3 className="font-semibold flex items-center gap-2 text-destructive">
          <AlertTriangle className="h-5 w-5" />
          Опасная зона
        </h3>
        <Separator />
        <div>
          <p className="text-sm mb-2">
            Удаление аккаунта — необратимое действие. Все ваши данные будут
            помечены как удалённые (soft delete). Заказы и платежи останутся в
            базе для отчётности.
          </p>
          <Label htmlFor="deleteConfirm">
            Введите ваш email ({user.email}) для подтверждения:
          </Label>
          <Input
            id="deleteConfirm"
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder={user.email}
            className="mb-2"
          />
          <Button
            variant="destructive"
            onClick={handleDeleteAccount}
            disabled={deleteConfirm !== user.email || deleteAccount.isPending}
          >
            <Trash2 className="h-4 w-4 mr-2" />
            {deleteAccount.isPending ? "Удаление..." : "Удалить аккаунт"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
