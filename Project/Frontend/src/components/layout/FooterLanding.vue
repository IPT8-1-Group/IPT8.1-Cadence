<script lang="ts" setup>
  import Logo from '@/components/ui/Logo.vue'

  const names = [ 'Sanjivan Selvarasa', 'Egor Biriukov', 'Gian Gaudenz', 'Zoe Bachman' ]
  const licenceUrl = 'https://disclaimer.bbzwinf.ch/'
</script>

<template>
  <footer
      class="w-full bg-[var(--surface-color)] border border-transparent
             border-t-[var(--border-color)] px-3 py-6 md:px-6"
  >
    <div class="grid grid-cols-1 md:grid-cols-3 items-center gap-4 text-center md:text-left">
      <RouterLink to="/" aria-label="Cadence Startseite" class="flex justify-center
                      md:justify-start">
        <Logo class="footer-logo w-[120px] min-w-[100px]"/>
      </RouterLink>

      <a
        :href="licenceUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="justify-self-center flex items-center gap-2 text-sm font-semibold text-[var(--text-color-light)] hover:text-[var(--secondary-color)] underline-offset-4 hover:underline transition duration-200"
      >
        Licence
        <i class="fa-solid fa-arrow-up-right-from-square text-xs" aria-hidden="true"></i>
        <span class="sr-only">(öffnet in neuem Tab)</span>
      </a>

      <ul class="names flex flex-wrap justify-center lg:justify-end gap-x-4 gap-y-1 lg:gap-x-3 text-sm text-[var(--text-color)]">
        <li v-for="(name, index) in names" :key="index">{{ name }}</li>
      </ul>
    </div>
  </footer>
</template>

<style scoped>
  @media (min-width: 1024px) {
    .names li:not(:last-child)::after {
      content: '·';
      margin-left: 0.75rem;
      color: var(--text-color-light);
    }
  }
  :root[data-theme='dark'] .footer-logo {
    filter: brightness(0) invert(0.95);
  }
</style>
