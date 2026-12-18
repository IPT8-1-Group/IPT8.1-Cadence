<script lang="ts" setup>
const props = defineProps<{
  title: string
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
}>()

const emit = defineEmits<{
  (e: 'click'): void
}>()
</script>

<template>
  <button
    :type="props.type ?? 'button'"
    :disabled="props.disabled ?? false"
    @click="emit('click')"
    class="flex justify-center items-center gap-2 cursor-pointer rounded-xl bg-[var(--primary-color)] px-5 py-2.5 text-sm font-semibold text-[var(--text-color-white)] transition duration-200 lift-hover disabled:cursor-not-allowed disabled:opacity-50"
  >
    <slot></slot>
    {{ props.title }}
  </button>
</template>
