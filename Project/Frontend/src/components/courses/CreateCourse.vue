<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import type {
  CourseScheduleRequest,
  CreateCourseRequest,
} from '@/types/course.ts'
import { courseDateKey } from '@/utils/outlineWeek'
import PopUpLayout from '@/components/layout/PopUpLayout.vue'

const props = defineProps<{
  fk_module_id: number
  busy?: boolean
  withSchedule?: boolean
  initialDate?: string
  initialDayCount?: number
  weekdays?: number[]
  created?: boolean
}>()

const titleInput = ref<HTMLInputElement | null>(null)
onMounted(() => titleInput.value?.focus())

const form = reactive({
  title: '',
  description: '',
  dayCount: props.initialDayCount ?? 1,
  firstDate: props.initialDate ?? courseDateKey(new Date()) ?? '',
  startTime: '08:15',
  endTime: '11:45',
})

const emit = defineEmits<{
  (e: 'close'): void
  (
    e: 'create',
    value: CreateCourseRequest,
    schedule?: CourseScheduleRequest,
  ): void
}>()

function onClose() {
  if (!props.busy) emit('close')
}

function onCreate() {
  if (
    props.busy ||
    !form.title.trim() ||
    !Number.isInteger(form.dayCount) ||
    form.dayCount < 1 ||
    form.dayCount > 365 ||
    (props.withSchedule && (!form.firstDate || form.endTime <= form.startTime))
  )
    return
  emit(
    'create',
    {
      title: form.title.trim(),
      desc: form.description.trim() || null,
      fk_module_id: props.fk_module_id,
      dayCount: form.dayCount,
    },
    props.withSchedule
      ? {
          firstDate: form.firstDate,
          startTime: form.startTime,
          endTime: form.endTime,
          weekdays: props.weekdays ?? [],
        }
      : undefined,
  )
}
</script>

<template>
  <PopUpLayout
    @close="onClose"
    @submit="onCreate"
    :busy="busy"
    title="Klasse hinzufügen"
    :submit-text="
      busy
        ? 'Wird gespeichert …'
        : created
          ? 'Planung erneut speichern'
          : 'Klasse erstellen'
    "
  >
    <slot></slot>
    <div>
      <label
        for="new-course-title"
        class="mb-2 block text-[15px] font-semibold text-[color:var(--primary-color)]"
        >Klassenname</label
      >
      <input
        id="new-course-title"
        ref="titleInput"
        required
        maxlength="100"
        pattern=".*\S.*"
        :disabled="busy || created"
        v-model="form.title"
        type="text"
        placeholder="z. B. D24a"
        class="focus:outline-1 outline-[var(--primary-color)] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
      />
    </div>

    <div v-if="withSchedule" class="grid gap-4 sm:grid-cols-2">
      <label
        class="grid gap-2 text-[15px] font-semibold text-[var(--primary-color)] sm:col-span-2"
      >
        Erster Unterrichtstag
        <input
          v-model="form.firstDate"
          type="date"
          required
          max="2038-01-19"
          :disabled="busy || created"
          class="w-full rounded-xl border border-[var(--border-color)] bg-[var(--surface-color)] px-4 py-3 text-base text-[var(--text-color)]"
        />
      </label>
    </div>

    <div>
      <label
        for="new-course-description"
        class="mb-2 block text-[15px] font-semibold text-[color:var(--primary-color)]"
        >Beschreibung (optional)</label
      >
      <textarea
        id="new-course-description"
        maxlength="255"
        :disabled="busy || created"
        v-model="form.description"
        rows="3"
        placeholder="Kurze Beschreibung eingeben"
        class="focus:outline-1 outline-[var(--primary-color)] max-h-[250px] min-h-[100px] w-full rounded-xl border border-[color:var(--border-color)] bg-[color:var(--surface-color)] px-4 py-3 text-base text-[color:var(--text-color)] placeholder:text-[color:var(--text-color-light)]"
      ></textarea>
    </div>
  </PopUpLayout>
</template>
