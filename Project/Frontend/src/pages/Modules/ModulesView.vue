<script lang="ts" setup>
import AppNavbar from '@/components/layout/AppNavbar.vue'
import Svg from '@/components/ui/Svg.vue'
import SectionComp from '@/components/ui/SectionComp.vue'
import { useModuleStore } from '@/stores/moduleStore.ts'
import { computed, onMounted, ref } from 'vue'
import { getModuleIcon } from '@/utils/moduleIcon.ts'
import { useRouter } from 'vue-router'
import type {
  CreateModuleRequestALearningObj,
  Module,
  ModuleListResponse,
  UpdateModuleRequest,
} from '@/types/module.ts'
import ModuleEditMenu from '@/components/modules/ModuleEditMenu.vue'
import ModuleOptionsMenu from '@/components/modules/ModuleOptionsMenu.vue'
import CreateModule from '@/components/modules/CreateModule.vue'
import { notification, showNotification, undoNotification } from '@/utils/notification.ts'
import PushInNotification from '@/components/ui/PushInNotification.vue'
import UpdateModule from '@/components/modules/UpdateModule.vue'

const moduleStore = useModuleStore()

const searchModule = ref<string>('')
const moduleData = ref<ModuleListResponse | null>(null)
const filteredModuleData = computed(() => {
  if (!moduleData.value) return null

  const searchTerms = searchModule.value.toLowerCase().match(/\S+/g) ?? []

  return moduleData.value.data.filter((module) => {
    const fields = [
      module.code.toLowerCase(),
      module.title.toLowerCase(),
      module.description?.toLowerCase() ?? '',
    ]

    return searchTerms.every((term) => fields.some((field) => field.includes(term)))
  })
})

const error = ref<string | null>(null)
onMounted(async () => {
  error.value = ''
  try {
    await moduleStore.getModules()
    moduleData.value = moduleStore.modulesData
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Module fehlgeschlagen'
  }
})

const router = useRouter()
async function routerToModuleDetailed(id: number) {
  await router.push(`/moduleDetail/${id}`)
}

const createModuleInitialValues = ref<CreateModuleRequestALearningObj>()
const duplicateIsLoading = ref(false)

async function moduleEditHandler(moduleId: number, event: string) {
  if (event === 'details') {
    if (updateModuleIsLoading.value || updateModuleIsSaving.value) return
    updateModuleIsLoading.value = true
    updateModuleError.value = null
    try {
      const module = await moduleStore.getModuleById(moduleId)
      if (!module) {
        showNotification(moduleStore.error ?? 'Modul konnte nicht geladen werden.')
        return
      }
      selectedModule.value = module
      updateModuleIsOpen.value = true
    } finally {
      updateModuleIsLoading.value = false
    }
    return
  }
  if (event === 'duplicate' && !duplicateIsLoading.value && !createModuleIsOpen.value) {
    duplicateIsLoading.value = true

    try {
      const original = await moduleStore.getModuleById(moduleId)

      if (!original) {
        showNotification(moduleStore.error ?? 'Modul konnte nicht geladen werden.')
        return
      }

      openCreateModule({
        code: '',
        title: `${original.title} (Kopie)`,
        description: original.description ?? '',
        learningObjectives: [...original.learningObjectives],
      })
    } finally {
      duplicateIsLoading.value = false
    }
  }
  if (event === 'outline') return router.push(`/outlinePlanning/${moduleId}`)
  if (event === 'detailPlan') return router.push(`/detailedplanning/${moduleId}`)
  else return
}

// edit module
const updateModuleIsOpen = ref<boolean>(false)
const updateModuleIsLoading = ref<boolean>(false)
const updateModuleIsSaving = ref<boolean>(false)
const updateModuleError = ref<string | null>(null)
const selectedModule = ref<Module | null>(null)
function switchUpdateModule() {
  if (updateModuleIsSaving.value) return
  updateModuleIsOpen.value = false
  selectedModule.value = null
  updateModuleError.value = null
}

async function onUpdateModule(module: UpdateModuleRequest) {
  if (updateModuleIsSaving.value) return
  if (!selectedModule.value) return (updateModuleError.value = 'Keine Modul ID gesetzt.')
  updateModuleError.value = null
  updateModuleIsSaving.value = true
  try {
    const data = await moduleStore.patchModule(selectedModule.value.id, module)
    if (!data) {
      updateModuleError.value = moduleStore.error ?? 'Modul konnte nicht aktualisiert werden.'
      return
    }
    const listItem = moduleData.value?.data.find((item) => item.id === data.id)
    if (listItem) {
      Object.assign(listItem, {
        code: data.code,
        title: data.title,
        description: data.description,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      })
    }
    updateModuleIsOpen.value = false
    selectedModule.value = null
    showNotification('Moduldaten gespeichert.')
  } finally {
    updateModuleIsSaving.value = false
  }
}

// create module
const createModuleIsOpen = ref<boolean>(false)
const createModuleIsSaving = ref(false)
const createModuleError = ref<string | null>(null)
const createdModuleId = ref<number | null>(null)

function openCreateModule(initialValues?: CreateModuleRequestALearningObj) {
  if (createModuleIsOpen.value) return
  createModuleInitialValues.value = initialValues
  createModuleError.value = null
  createdModuleId.value = null
  createModuleIsOpen.value = true
}

function resetCreateModule() {
  createModuleIsOpen.value = false
  createModuleInitialValues.value = undefined
  createModuleError.value = null
  createdModuleId.value = null
}

function closeCreateModule() {
  if (!createModuleIsSaving.value) resetCreateModule()
}

async function onCreateModule(value: CreateModuleRequestALearningObj) {
  if (!createModuleIsOpen.value || createModuleIsSaving.value) return
  createModuleIsSaving.value = true
  createModuleError.value = null

  try {
    let moduleId = createdModuleId.value
    const retryingLearningObjectives = moduleId !== null
    const learningObjectives = value.learningObjectives.map((text) => text.trim()).filter(Boolean)

    if (moduleId === null) {
      const data = await moduleStore.createModule({
        description: value.description,
        title: value.title,
        code: value.code,
      })
      if (data?.id == null) {
        createModuleError.value = moduleStore.error ?? 'Modul konnte nicht erstellt werden.'
        return
      }

      moduleId = createdModuleId.value = data.id
      const modules = await moduleStore.getModules()
      if (modules) moduleData.value = modules
    }

    if (retryingLearningObjectives || learningObjectives.length > 0) {
      const saved = await moduleStore.replaceLearningObjectives(moduleId, learningObjectives)
      if (!saved) {
        createModuleError.value = moduleStore.error ?? 'Lernziele konnten nicht gespeichert werden.'
        return
      }
    }

    resetCreateModule()
  } finally {
    createModuleIsSaving.value = false
  }
}

async function onDeleteModule(id: number) {
  const errorMessage = 'Modul konnte nicht gelöscht werden.'

  try {
    await moduleStore.deleteModule(id)

    showNotification(moduleStore.error == null ? 'Modul gelöscht.' : errorMessage)

    if (moduleStore.error == null) {
      setTimeout(() => router.push('/modules'), 1000)
    }
  } catch {
    showNotification(errorMessage)
  }
}
</script>
<template>
  <AppNavbar></AppNavbar>

  <SectionComp>
    <Transition name="notification">
      <PushInNotification
        v-if="notification"
        :key="notification.id"
        :notification="notification.message"
        :undo-on="Boolean(notification.undo)"
        @undo="undoNotification"
        @close="notification = null"
      >
        <i class="fa-solid fa-circle-info" aria-hidden="true"></i>
      </PushInNotification>
    </Transition>

    <header class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 mx-8 my-8">
      <div class="flex flex-col items-start justify-center gap-3 min-w-0">
        <h1>Module verwalten</h1>
        <p class="text-[var(--text-color-light)]">
          Verwalte deine Module und behalte den Überblick über alle Inhalte, Kurse und zugehörigen
          Planungen.
        </p>
      </div>
      <div
        class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto shrink-0"
      >
        <label
          class="flex h-10 w-full sm:w-[220px] md:w-[240px] lg:w-[260px] min-w-0 items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--surface-color)] px-3 text-sm text-[var(--text-color-light)]"
        >
          <i class="fa-solid fa-magnifying-glass text-sm shrink-0"></i>
          <input
            v-model="searchModule"
            type="text"
            placeholder="Module suchen ..."
            class="w-full min-w-0 bg-transparent text-sm text-[var(--text-color)] placeholder:text-[var(--text-color-light)] outline-none"
          />
        </label>
        <button
          type="button"
          @click="openCreateModule()"
          class="lift-hover cursor-pointer flex h-10 w-auto shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--primary-color,#0A2A66)] px-4 text-sm font-medium text-white shadow-lg"
        >
          <i class="fa-solid fa-plus"></i>
          Neues Modul
        </button>
      </div>
    </header>
    <div class="grid grid-cols-1 gap-3 mx-8 my-8">
      <CreateModule
        v-if="createModuleIsOpen"
        :initial-values="createModuleInitialValues"
        :busy="createModuleIsSaving"
        :created="createdModuleId !== null"
        @close="closeCreateModule"
        @create="onCreateModule"
        class="mt-5"
      >
        <p v-if="createModuleError" role="alert" class="text-[var(--error-color)] text-xs my-2">
          {{ createModuleError.trim() }}
        </p>
      </CreateModule>

      <UpdateModule
        v-if="updateModuleIsOpen && selectedModule"
        :key="selectedModule.id"
        :code="selectedModule.code"
        :title="selectedModule.title"
        :description="selectedModule.description"
        :learning-objectives="selectedModule.learningObjectives"
        :external-url="selectedModule.externalUrl"
        :assessments="selectedModule.assessments"
        :saving="updateModuleIsSaving"
        @close="switchUpdateModule"
        @update="onUpdateModule"
        class="mt-5"
      >
        <p v-if="updateModuleError" role="alert" class="text-[var(--error-color)] text-xs my-2">
          {{ updateModuleError?.trim() }}
        </p>
      </UpdateModule>

      <p v-if="updateModuleIsLoading" role="status" class="text-sm text-[var(--text-color-light)]">
        Moduldaten werden geladen …
      </p>

      <div
        v-for="module in filteredModuleData"
        @click="routerToModuleDetailed(module.id)"
        :key="module.id"
        class="has-[button[aria-expanded=true]]:z-40 hover:shadow-xl lift-hover cursor-pointer shadow-lg col-span-1 w-full flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-6 py-4 border border-[var(--border-color)] bg-[var(--surface-color)] rounded-2xl"
      >
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <Svg
            class="w-[60px] h-[60px] shrink-0 rounded-lg bg-[var(--secondary-color-light)] text-[var(--secondary-color)]"
          >
            <i :class="getModuleIcon(module.title)" class="sm:text-[40px] text-[35px]"></i>
          </Svg>
          <div class="min-w-0">
            <h3 class="font-semibold text-sm sm:text-m text-[var(--text-color)]">
              {{ module.code }} - {{ module.title.trim().slice(0, 120) }}
            </h3>
            <p class="mt-1 text-xs sm:text-sm text-[var(--text-color-light)]">
              {{ module.description?.trim().slice(0, 120) }}
            </p>
          </div>
        </div>

        <div
          class="sm:flex flex-wrap lg:flex-nowrap items-center gap-x-4 gap-y-3 lg:gap-6 xl:gap-8 shrink-0 hidden sm:not-[hidden]:"
        >
          <div class="border-l border-[var(--border-color)] pl-5">
            <span class="sm:text-sm text-xs text-[var(--text-color-light)]">Kurse</span>
            <p class="mt-1 sm:text-sm text-xs text-[var(--text-color)]">
              {{ module.courseCount ?? 'Nicht gesetzt' }}
            </p>
          </div>
          <div class="border-l border-[var(--border-color)] pl-5">
            <span class="sm:text-sm text-xs text-[var(--text-color-light)]">Erstellt am</span>
            <p class="mt-1 sm:text-sm text-xs text-[var(--text-color)]">
              {{ module.createdAt ?? 'Nicht gesetzt' }}
            </p>
          </div>
          <div class="border-l border-[var(--border-color)] pl-5">
            <span class="sm:text-sm text-xs text-[var(--text-color-light)]"
              >Zuletzt bearbeitet</span
            >
            <p class="mt-1 sm:text-sm text-xs text-[var(--text-color)]">
              {{ module.updatedAt ?? 'Nicht gesetzt' }}
            </p>
          </div>
        </div>
        <div class="flex items-center justify-end gap-3 shrink-0">
          <ModuleEditMenu @select="moduleEditHandler(module.id, $event)"></ModuleEditMenu>
          <ModuleOptionsMenu
            @select="moduleEditHandler(module.id, $event)"
            @delete="onDeleteModule(module.id)"
          ></ModuleOptionsMenu>
        </div>
      </div>

      <div
        v-if="filteredModuleData?.length === 0"
        class="px-6 py-4 col-span-1 w-full text-center flex items-center justify-center gap-2 text-[var(--text-color)] text-sm"
      >
        <Svg>
          <i class="fa-solid fa-magnifying-glass"></i>
        </Svg>
        <span>Keine Einträge gefunden.</span>
      </div>
    </div>
  </SectionComp>
</template>

<style scoped>
.notification-leave-active {
  transition:
    opacity 250ms ease-out,
    transform 250ms ease-out;
  pointer-events: none;
}

.notification-leave-to {
  opacity: 0;
  transform: translateY(-20px);
}
</style>
