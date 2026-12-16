<script lang="ts" setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'

type Crumb = { label: string; to?: string }

const route = useRoute()

const crumbs = computed<Crumb[]>(() => {
  const id = route.params.id
  const moduleId = typeof id === 'string' && id ? id : null

  if (route.name === 'ModuleDetail') {
    return [{ label: 'Module', to: '/modules' }, { label: 'Übersicht' }]
  }

  if (route.name === 'OutlinePlanning') {
    return [
      { label: 'Module', to: '/modules' },
      ...(moduleId ? [{ label: 'Übersicht', to: `/moduledetail/${moduleId}` }] : []),
      { label: 'Grobplanung' },
    ]
  }

  if (route.name === 'DetailedPlanning') {
    return [
      { label: 'Module', to: '/modules' },
      ...(moduleId ? [{ label: 'Übersicht', to: `/moduledetail/${moduleId}` }] : []),
      { label: 'Feinplanung' },
    ]
  }

  return []
})
</script>

<template>
  <nav
    v-if="crumbs.length > 1"
    aria-label="Breadcrumb"
    class="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 my-4"
  >
    <ol class="flex flex-wrap items-center gap-2 text-sm text-[var(--text-color-light)]">
      <li v-for="(crumb, index) in crumbs" :key="index" class="flex items-center gap-2">
        <i
          v-if="index > 0"
          class="fa-solid fa-chevron-right text-[10px]"
          aria-hidden="true"
        ></i>
        <RouterLink
          v-if="crumb.to"
          :to="crumb.to"
          class="hover:text-[var(--secondary-color)] hover:underline underline-offset-4 transition duration-150"
        >
          {{ crumb.label }}
        </RouterLink>
        <span v-else class="font-medium text-[var(--text-color)]">
          {{ crumb.label }}
        </span>
      </li>
    </ol>
  </nav>
</template>
