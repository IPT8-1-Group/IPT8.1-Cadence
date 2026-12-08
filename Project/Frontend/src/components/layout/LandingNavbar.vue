<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import Logo from '@/components/ui/Logo.vue'
import Svg from '@/components/ui/Svg.vue'

const links = [
  { id: 'ablauf', label: "So funktioniert's", icon: 'fa-solid fa-list-ol' },
  { id: 'funktionen', label: 'Funktionen', icon: 'fa-solid fa-layer-group' },
  { id: 'planung', label: 'Planung', icon: 'fa-regular fa-calendar' },
]

const activeId = ref<string | null>(null)
let frame = 0

function updateActive() {
  frame = 0
  let current: string | null = null
  for (const link of links) {
    const section = document.getElementById(link.id)
    if (section && section.getBoundingClientRect().top <= 120) current = link.id
  }
  activeId.value = current
}

function onScroll() {
  if (!frame) frame = requestAnimationFrame(updateActive)
}

onMounted(() => {
  updateActive()
  window.addEventListener('scroll', onScroll, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  cancelAnimationFrame(frame)
})
</script>

<template>
  <nav
    class="z-999 sticky inset-x-0 top-0 bg-[var(--surface-color)] px-3 py-3 md:px-6 grid grid-cols-2 md:grid-cols-8 gap-2 md:gap-5 items-center justify-center w-full border border-transparent border-b-[var(--border-color)]"
    aria-label="Hauptnavigation">
    <RouterLink to="/" aria-label="Cadence Startseite"
      class="order-1 md:order-none col-span-1 flex items-center justify-start md:justify-center min-w-[30px] h-full">
      <Logo class="landing-logo w-[120px] min-w-[100px]" />
    </RouterLink>

    <div
      class="fixed inset-x-0 bottom-0 z-999 order-3 md:static md:order-none col-span-2 md:col-span-4 flex items-center justify-center gap-2 border-t border-[var(--border-color)] bg-[var(--surface-color)] px-3 pt-1 pb-[env(safe-area-inset-bottom)] md:border-0 md:bg-transparent md:px-0 md:py-0 md:gap-1 md:justify-start">
      <a v-for="link in links" :key="link.id" :href="`#${link.id}`" :class="{ 'is-active': activeId === link.id }"
        :aria-current="activeId === link.id ? 'location' : undefined"
        class="hover:border-b-[var(--border-color)] transition duration-200 text-[var(--text-color-light)] cursor-pointer px-3 py-2 flex flex-col md:flex-row items-center justify-center h-full gap-1 md:gap-2 text-xs md:text-sm font-semibold border border-transparent border-b-[3px]">
        <Svg class="svg">
          <i :class="link.icon" class="text-lg md:text-base"></i>
        </Svg>
        <span>{{ link.label }}</span>
      </a>
    </div>

    <div class="order-2 md:order-none col-span-1 md:col-span-3 flex items-center justify-end gap-2">
      <RouterLink to="/login" aria-label="Anmelden"
        class="hover:border-[var(--secondary-color)] hover:text-[var(--secondary-color)] transition duration-200 text-[var(--text-color-light)] cursor-pointer px-3 py-2 flex items-center justify-center h-full gap-2 text-sm font-semibold border border-[var(--border-color)] rounded-xl">
        <Svg class="svg">
          <i class="fa-solid fa-arrow-right-to-bracket"></i>
        </Svg>
        <span class="hidden sm:inline">Anmelden</span>
      </RouterLink>

      <RouterLink to="/register"
        class="lift-hover transition duration-200 cursor-pointer px-3 py-2 flex items-center justify-center h-full gap-2 text-sm font-semibold rounded-xl bg-[var(--primary-color)] text-[var(--surface-color)] whitespace-nowrap">
        Zugang anfragen
      </RouterLink>
    </div>
  </nav>
</template>

<style scoped>
.is-active {
  font-weight: bold;
  border-bottom: 3px var(--secondary-color) solid;
  color: var(--text-color);
}

.is-active .svg {
  color: var(--secondary-color);
}

:root[data-theme='dark'] .landing-logo {
  filter: brightness(0) invert(0.95);
}
</style>
