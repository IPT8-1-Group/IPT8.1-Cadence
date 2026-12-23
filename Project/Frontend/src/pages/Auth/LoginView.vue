<script lang="ts" setup>
import { ref } from 'vue'
import Logo from '@/components/ui/Logo.vue'
import Svg from '@/components/ui/Svg.vue'
import { useAuthStore } from '@/stores/authStore.ts'
import { useRoute, useRouter } from 'vue-router'
import BgAuth from '@/components/ui/BgAuth.vue'

const showPassword = ref(false)
const error = ref<string | null>(null)
const signingIn = ref(false)

const password = ref<string>('')
const email = ref<string>('')

const authStore = useAuthStore()

const router = useRouter()
const route = useRoute()
async function sendLogin() {
  if (signingIn.value) return
  signingIn.value = true
  error.value = null

  try {
    const valid = await authStore.login(email.value, password.value)
    if (valid)
      return await router.replace({ name: authStore.isAdmin ? 'RegistrationRequest' : 'Dashboard' })
    error.value = authStore.error
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Anmeldung fehlgeschlagen'
  } finally {
    signingIn.value = false
  }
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
    <BgAuth></BgAuth>

    <div class="w-full max-w-md">
      <form
        @submit.prevent="sendLogin"
        :aria-busy="signingIn"
        class="space-y-5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] p-6 shadow-lg sm:p-8 -z-1"
        action="#"
      >
        <div class="mb-6 text-center">
          <h1 class="text-2xl font-bold text-[var(--text-color)]">Anmelden</h1>
          <p class="mt-2 text-sm text-[var(--text-color-light)]">
            Melde dich an, um deine Unterrichtsplanung fortzusetzen.
          </p>
        </div>
        <div class="relative">
          <input
            v-model="email"
            type="email"
            name="email"
            id="email"
            class="block w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-color)] p-2.5 pl-10 text-[var(--text-color)] placeholder:text-[var(--text-color-light)] focus:border-[var(--secondary-color)] focus:outline-none focus:ring-1 focus:ring-[var(--secondary-color)]"
            placeholder="E-Mail-Adresse"
            required
          />
          <i
            class="fa-regular fa-envelope pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-color-light)]"
            aria-hidden="true"
          ></i>
        </div>
        <div>
          <div class="relative">
            <input
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              name="password"
              id="password"
              placeholder="Passwort"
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
              :aria-label="showPassword ? 'Passwort verbergen' : 'Passwort anzeigen'"
              :aria-pressed="showPassword"
              @click="showPassword = !showPassword"
            >
              <i
                class="cursor-pointer"
                :class="showPassword ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye'"
                aria-hidden="true"
              ></i>
            </button>
          </div>
        </div>
        <button
          type="submit"
          :disabled="signingIn"
          class="flex items-center justify-center gap-1 cursor-pointer lift-hover w-full rounded-xl bg-[var(--primary-color)] px-5 py-3 text-sm font-semibold text-[var(--text-color-white)] transition duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--primary-color)] focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          Anmelden
          <Svg>
            <i class="fa-solid fa-angle-right"></i>
          </Svg>
        </button>

        <RouterLink
          to="/register"
          type="submit"
          class="flex items-center justify-center gap-1 cursor-pointer lift-hover w-full rounded-xl bg-transparent px-5 py-3 text-sm font-semibold text-[var(--primary-color)] border-2 border-[var(--primary-color)] transition duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--primary-color)] focus-visible:ring-offset-2 active:scale-[0.98]"
        >
          Noch kein Konto?
        </RouterLink>

        <p v-if="error" class="text-[var(--error-color)] text-xs my-2">{{ error?.trim() }}</p>

        <p
          v-if="route.query.reason === 'password-changed'"
          role="status"
          class="text-sm text-[var(--success-color)]"
        >
          Passwort erfolgreich geändert. Bitte melde dich mit deinem neuen Passwort an.
        </p>
      </form>
    </div>
  </section>
</template>
