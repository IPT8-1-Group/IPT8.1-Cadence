<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import Svg from '@/components/ui/Svg.vue'
import type { PatchModuleRequest } from '@/types/module.ts'

const props = defineProps<{
  code: string
  title: string
  description: string | null
  learningObjectives: string[]
  saving?: boolean
}>()

const form = reactive({
  code: props.code,
  title: props.title,
  description: props.description ?? '',
})

const validationError = ref<string | null>(null)
const canSave = computed(
  () => !props.saving && Boolean(form.code.trim()) && Boolean(form.title.trim()),
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'update', value: PatchModuleRequest): void
}>()

function onClose() {
  if (props.saving) return
  emit('close')
}

function onUpdate() {
  if (props.saving) return
  validationError.value = null
  if (!form.code.trim() || !form.title.trim()) {
    validationError.value = 'Modulnummer und Titel dürfen nicht leer sein.'
    return
  }
  if (
    form.code.trim().length > 20 ||
    form.title.trim().length > 100 ||
    form.description.length > 255
  ) {
    validationError.value =
      'Modulnummer: maximal 20, Titel: maximal 100, Beschreibung: maximal 255 Zeichen.'
    return
  }
  emit('update', {
    code: form.code.trim(),
    title: form.title.trim(),
    description: form.description,
  })
}
</script>

<template>
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby="update-module-title"
    class="fixed inset-0 z-50 flex items-center justify-center bg-[color:color-mix(in_srgb,var(--text-color)_30%,transparent)] p-4 backdrop-blur-sm"
  >
    <form
      @submit.prevent="onUpdate"
      :aria-busy="saving"
      class="max-h-[600px] overflow-y-auto flex h-full w-full max-w-[640px] flex-col rounded-3xl bg-[color:var(--surface-color)] shadow-2xl font-[family-name:var(--font-family)]"
    >
      <div
        class="flex items-center justify-between border-b border-[color:var(--border-color)] px-7 py-6"
      >
        <div class="flex items-center gap-4">
          <h1 id="update-module-title" class="font-bold leading-tight text-[var(--primary-color)]">
            Modul bearbeiten
          </h1>
        </div>
        <button
          type="button"
          aria-label="Bearbeiten schliessen"
          :disabled="saving"
          @click.stop="onClose"
          class="lift-hover flex items-center justify-center h-[35px] w-[35px] rounded-lg bg-[var(--primary-color-light)] text-[var(--primary-color)] cursor-pointer disabled:opacity-50 disabled:cursor-wait"
        >
          <i class="fa-solid fa-x"></i>
        </button>
      </div>

      <div class="space-y-5 px-7 py-6">
        <div class="grid grid-cols-[1fr_1.6fr] gap-4">
          <div>
            <label class="mb-2 block text-[15px] font-semibold text-[color:var(--primary-color)]"
              >Modulnummer *</label
            >
            <input
              required
              maxlength="20"
              :disabled="saving"
              v-model="form.code"
              type="text"
              placeholder="z. B. M321"
              class="focus:outline-1 outline-[var(--primary-color)] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
            />
          </div>
          <div>
            <label class="mb-2 block text-[15px] font-semibold text-[color:var(--primary-color)]"
              >Titel *</label
            >
            <input
              required
              maxlength="100"
              :disabled="saving"
              v-model="form.title"
              type="text"
              placeholder="z. B. Verteilte Systeme"
              class="focus:outline-1 outline-[var(--primary-color)] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
            />
          </div>
        </div>

        <div>
          <label class="mb-2 block text-[15px] font-semibold text-[color:var(--primary-color)]"
            >Beschreibung</label
          >
          <textarea
            v-model="form.description"
            maxlength="255"
            :disabled="saving"
            rows="3"
            placeholder="Worum geht es in diesem Modul?"
            class="focus:outline-1 outline-[var(--primary-color)] max-h-[250px] min-h-[100px] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
          ></textarea>
        </div>

        <div>
          <div class="mb-2 flex items-baseline gap-2">
            <span class="text-[15px] font-semibold text-[color:var(--primary-color)]"
              >Lernziele</span
            >
          </div>
          <div class="flex flex-col gap-2">
            <input
              v-for="(lernziel, i) in learningObjectives"
              :key="i"
              :value="lernziel"
              :aria-label="`Lernziel ${i + 1}`"
              readonly
              type="text"
              placeholder="z. B. REST-Schnittstellen anwenden"
              class="focus:outline-1 outline-[var(--primary-color)] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
            />
          </div>
          <p class="mt-2 text-sm text-[var(--text-color-light)]">
            Das Bearbeiten von Lernzielen ist zurzeit nicht verfügbar.
          </p>
        </div>
      </div>
      <div
        class="flex flex-col items-end gap-3 border-t border-[color:var(--border-color)] bg-[color:var(--background-color)] px-7 py-4"
      >
        <div class="flex gap-3">
          <button
            type="button"
            :disabled="saving"
            @click.stop="onClose"
            class="lift-hover cursor-pointer transition duration-75 rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] hover:bg-[color:var(--hover-light-color)] h-[50px] px-5 text-[15px] font-semibold text-[color:var(--primary-color)]"
          >
            Abbrechen
          </button>
          <button
            type="submit"
            :disabled="!canSave"
            class="lift-hover cursor-pointer inline-flex items-center gap-1 rounded-xl bg-[color:var(--primary-color)] h-[50px] px-5 text-[15px] font-semibold text-[color:var(--text-color-white)] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Svg>
              <i class="fa-solid fa-check"></i>
            </Svg>
            {{ saving ? 'Wird gespeichert …' : 'Änderungen speichern' }}
          </button>
        </div>
        <p v-if="validationError" role="alert" class="text-[var(--error-color)] text-xs my-2">
          {{ validationError }}
        </p>
        <slot></slot>
      </div>
    </form>
  </div>
</template>
