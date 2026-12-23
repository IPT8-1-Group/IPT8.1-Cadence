<script setup lang="ts">
import { reactive } from 'vue'
import Svg from '@/components/ui/Svg.vue'
import type { CreateModuleRequestALearningObj } from '@/types/module.ts'
import PopUpLayout from '@/components/layout/PopUpLayout.vue'

function addLernziel() {
  if (!props.busy) form.learningObjectives.push('')
}

const props = defineProps<{
  initialValues?: CreateModuleRequestALearningObj
  busy?: boolean
  created?: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'create', value: CreateModuleRequestALearningObj): void
}>()

const form = reactive({
  code: props.initialValues?.code ?? '',
  title: props.initialValues?.title ?? '',
  description: props.initialValues?.description ?? '',
  learningObjectives: props.initialValues?.learningObjectives.length
    ? [...props.initialValues.learningObjectives]
    : [''],
})

function onClose() {
  emit('close')
  form.code = ''
  form.title = ''
  form.description = ''
  form.learningObjectives = ['']
}

function onCreate() {
  if (props.busy) return
  emit('create', {
    code: form.code,
    title: form.title,
    description: form.description,
    learningObjectives: form.learningObjectives,
  })
}
</script>

<template>
  <PopUpLayout
    @submit="onCreate"
    @close="onClose"
    title="Neues Modul erstellen"
    :busy="busy"
    :submit-text="busy ? 'Wird gespeichert …' : created ? 'Lernziele speichern' : 'Modul erstellen'"
  >
    <p v-if="created && !busy" class="text-sm text-[var(--text-color-light)]">
      Das Modul wurde bereits erstellt. Du kannst die Lernziele erneut speichern.
    </p>
    <slot />

    <div class="grid grid-cols-[1fr_1.6fr] gap-4">
      <div>
        <label class="mb-2 block text-[15px] font-semibold text-[color:var(--primary-color)]"
          >Modulnummer *</label
        >
        <input
          required
          :disabled="busy || created"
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
          :disabled="busy || created"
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
        :disabled="busy || created"
        v-model="form.description"
        rows="3"
        placeholder="Worum geht es in diesem Modul?"
        class="focus:outline-1 outline-[var(--primary-color)] max-h-[250px] min-h-[100px] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
      ></textarea>
    </div>

    <div>
      <div class="mb-2 flex items-baseline gap-2">
        <span class="text-[15px] font-semibold text-[color:var(--primary-color)]">Lernziele</span>
        <span class="text-sm text-[color:var(--text-color-light)]">Optional</span>
      </div>
      <div class="flex flex-col gap-2 items-center justify-center">
        <input
          v-for="(lernziel, i) in form.learningObjectives"
          :key="i"
          :disabled="busy"
          v-model="form.learningObjectives[i]"
          type="text"
          placeholder="z. B. REST-Schnittstellen anwenden"
          class="focus:outline-1 outline-[var(--primary-color)] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
        />
      </div>
      <div
        @click="addLernziel"
        class="hover:text-[var(--secondary-color)] cursor-pointer select-none mt-3 flex items-center gap-1 text-[15px] font-semibold text-[color:var(--primary-color)]"
      >
        <Svg>
          <i class="fa-solid fa-plus"></i>
        </Svg>
        Lernziel hinzufügen
      </div>
    </div>
  </PopUpLayout>
</template>
