import { createApp } from 'vue'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import Aura from '@primeuix/themes/aura'

import App from './App.vue'
import router from './router'
import { useAuthStore } from '@/stores/authStore.ts'

import './styles/main.css'
import './styles/variables.css'
import { initializeTheme } from '@/utils/theme.ts'

initializeTheme()

async function startApp() {
  const app = createApp(App)
  const pinia = createPinia()

  app.use(pinia)
  app.use(PrimeVue, {
    theme: {
      preset: Aura,
      options: { darkModeSelector: '[data-theme="dark"]' },
    },
  })
  await useAuthStore(pinia).restoreSession()

  app.use(router)
  app.mount('#app')
}

void startApp()
