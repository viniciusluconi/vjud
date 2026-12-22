<template>
  <!-- The reading on the left and the facts beside it; one column on narrow windows. -->
  <div
    class="grid items-start gap-4"
    :class="{ 'xl:grid-cols-[minmax(0,1fr)_22rem]': $slots.side }"
  >
    <div class="min-w-0 space-y-4"><slot /></div>
    <aside v-if="$slots.side" class="min-w-0 space-y-4 empty:hidden"><slot name="side" /></aside>
  </div>
</template>
