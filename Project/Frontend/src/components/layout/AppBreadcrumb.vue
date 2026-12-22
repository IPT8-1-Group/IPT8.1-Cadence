<script lang="ts" setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'

type Crumb = { label: string; to?: string }

// Unterseiten eines Moduls, die nach der Uebersicht angezeigt werden
const planningPages: Record<string, string> = {
  OutlinePlanning: 'Grobplanung',
  DetailedPlanning: 'Feinplanung',
}

const route = useRoute()

const crumbs = computed<Crumb[]>(() => {
  const name = String(route.name ?? '')
  const moduleId = typeof route.params.id === 'string' ? route.params.id : ''

  if (name === 'ModuleDetail') {
    return [{ label: 'Module', to: '/modules' }, { label: 'Übersicht' }]
  }

  // Bei Grob- und Feinplanung ueber die Moduluebersicht zurueck navigierbar machen
  if (planningPages[name]) {
    return [
      { label: 'Module', to: '/modules' },
      ...(moduleId ? [{ label: 'Übersicht', to: `/moduledetail/${moduleId}` }] : []),
      { label: planningPages[name] },
    ]
  }

  return []
})
</script>

<template>
  <!-- Einzelne Seiten wie Dashboard oder Module brauchen keinen Breadcrumb -->
  <nav
    v-if="crumbs.length > 1"
    aria-label="Breadcrumb"
    class="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 my-4"
  >
    <ol class="flex flex-wrap items-center gap-2 text-sm text-[var(--text-color-light)]">
      <li v-for="(crumb, index) in crumbs" :key="crumb.label" class="flex items-center gap-2">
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
