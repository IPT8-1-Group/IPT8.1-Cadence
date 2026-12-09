<script lang="ts" setup>
import Logo from '@/components/ui/Logo.vue'
import Svg from '@/components/ui/Svg.vue'
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/authStore.ts'
import { useRoute } from 'vue-router'

const route = useRoute()
const token = computed(() => {
  const value = route.query.token
  return typeof value === 'string' ? value : ''
})

const showNewPassword = ref(false)
const showConfirmPassword = ref(false)
const error = ref<string | null>(null)
const success = ref<string | null>(null)

const newPassword = ref<string>('')
const confirmPassword = ref<string>('')

const authStore = useAuthStore()

async function onSetPassword() {
  error.value = null
  success.value = null

  if (newPassword.value === '' || confirmPassword.value === '')
    return (error.value = 'Passwortfeld ist leer.')

  if (newPassword.value != confirmPassword.value)
    return (error.value = 'Passwörter stimmen nicht überein')

  const message = await authStore.setPassword(token.value, newPassword.value)
  if (message) return (success.value = 'Passwort erfolgreich geändert.')
  error.value = authStore?.error ? authStore.error : 'Fehler beim setzen des Passworts'
}
</script>

<template>
  <header class="fixed top-0 left-0 px-6 py-8 sm:px-10">
    <RouterLink
      to="/"
      class="inline-block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-color)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background-color)]"
    >
      <Logo class="w-[120px]"></Logo>
    </RouterLink>
  </header>

  <section class="flex min-h-screen items-center justify-center px-6 py-12">
    <img
      src="../../assets/images/bg-auth.svg"
      alt="background image login page"
      class="fixed inset-x-0 bottom-0 -z-1"
    />

    <div class="w-full max-w-md">
      <form
        @submit.prevent="onSetPassword"
        class="space-y-5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] p-6 shadow-lg sm:p-8 -z-1"
        action="#"
      >
        <div class="mb-6 text-center">
          <h1 class="text-2xl font-bold text-[var(--text-color)]">Passwort festlegen</h1>
          <p class="mt-2 text-sm text-[var(--text-color-light)]">
            Dein Konto ist bereit. Lege dein Passwort fest, um zu starten.
          </p>
        </div>
        <div class="flex gap-4 flex-col">
          <div class="relative">
            <input
              v-model="newPassword"
              :type="showNewPassword ? 'text' : 'password'"
              name="newPassword"
              id="newPassword"
              placeholder="Neues Passwort"
              class="block w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-color)] p-2.5 pl-10 pr-10 text-[var(--text-color)] placeholder:text-[var(--text-color-light)] focus:border-[var(--secondary-color)] focus:outline-none focus:ring-1 focus:ring-[var(--secondary-color)]"
              required
            />
            <i
              class="fa-solid fa-lock pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-color-light)]"
              aria-hidden="true"
            ></i>
            <button
              type="button"
              class="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-color-light)] hover:text-[var(--text-color)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-color)]"
              :aria-label="showNewPassword ? 'Passwort verbergen' : 'Passwort anzeigen'"
              :aria-pressed="showNewPassword"
              @click="showNewPassword = !showNewPassword"
            >
              <i
                class="cursor-pointer"
                :class="showNewPassword ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye'"
                aria-hidden="true"
              ></i>
            </button>
          </div>

          <div class="relative">
            <input
              v-model="confirmPassword"
              :type="showConfirmPassword ? 'text' : 'password'"
              name="newPassword"
              id="newPassword"
              placeholder="Passwort bestätigen"
              class="block w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-color)] p-2.5 pl-10 pr-10 text-[var(--text-color)] placeholder:text-[var(--text-color-light)] focus:border-[var(--secondary-color)] focus:outline-none focus:ring-1 focus:ring-[var(--secondary-color)]"
              required
            />
            <i
              class="fa-solid fa-lock pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-color-light)]"
              aria-hidden="true"
            ></i>
            <button
              type="button"
              class="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-color-light)] hover:text-[var(--text-color)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-color)]"
              :aria-label="showConfirmPassword ? 'Passwort verbergen' : 'Passwort anzeigen'"
              :aria-pressed="showConfirmPassword"
              @click="showConfirmPassword = !showConfirmPassword"
            >
              <i
                class="cursor-pointer"
                :class="showConfirmPassword ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye'"
                aria-hidden="true"
              ></i>
            </button>
          </div>
        </div>
        <button
          type="submit"
          class="flex items-center justify-center gap-1 cursor-pointer lift-hover w-full rounded-xl bg-[var(--primary-color)] px-5 py-3 text-sm font-semibold text-[var(--text-color-white)] transition duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--primary-color)] focus-visible:ring-offset-2 active:scale-[0.98]"
        >
          Passwort festlegen
          <Svg>
            <i class="fa-solid fa-angle-right"></i>
          </Svg>
        </button>

        <RouterLink
          to="/login"
          type="submit"
          class="flex items-center justify-center gap-1 cursor-pointer lift-hover w-full rounded-xl bg-transparent px-5 py-3 text-sm font-semibold text-[var(--primary-color)] border-2 border-[var(--primary-color)] transition duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--primary-color)] focus-visible:ring-offset-2 active:scale-[0.98]"
        >
          Zur Anmeldung
        </RouterLink>

        <p v-if="error" class="text-[var(--error-color)] text-xs my-2">{{ error?.trim() }}</p>

        <p v-if="success" class="text-[var(--success-color)] text-xs my-2">{{ success?.trim() }}</p>
      </form>
    </div>
  </section>
</template>
