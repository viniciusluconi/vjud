<template>
  <!-- VJud's own drawing in the flat, outlined style of WhatsApp Web's home cards: a case file with
       the scales of justice, a chat bubble and an approval seal, in the panel's colours. -->
  <svg viewBox="0 0 180 120" fill="none" aria-hidden="true" class="home-illustration">
    <g stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">
      <!-- Case file -->
      <g transform="rotate(-7 92 62)">
        <path class="tint line" d="M66 14h40l18 18v66a8 8 0 0 1-8 8H66a8 8 0 0 1-8-8V22a8 8 0 0 1 8-8Z" />
        <path class="strong line" d="M106 14v12a6 6 0 0 0 6 6h12Z" />
        <!-- Scales of justice -->
        <path class="line" d="M91 38v35M80 78h22M73 46.5h36" />
        <path class="strong line" d="M84 73h14a3 3 0 0 1 3 3v2H81v-2a3 3 0 0 1 3-3Z" />
        <circle class="strong line" cx="91" cy="37" r="3.5" />
        <path class="line" d="m73 46.5-7 14M73 46.5l7 14M109 46.5l-7 14M109 46.5l7 14" />
        <path class="mid line" d="M65 60.5h16a8 8 0 0 1-16 0ZM101 60.5h16a8 8 0 0 1-16 0Z" />
        <path class="line" d="M70 90h42M70 97h26" />
      </g>
      <!-- Chat bubble -->
      <path class="strong line" d="M27 52h34a9 9 0 0 1 9 9v16a9 9 0 0 1-9 9H41L29 96V86h-2a9 9 0 0 1-9-9V61a9 9 0 0 1 9-9Z" />
      <path class="on-strong" d="M29 64h30M29 73h19" stroke-width="3" />
      <!-- Approval seal -->
      <circle class="mid line" cx="137" cy="80" r="17" />
      <path class="line" d="m129 80.5 5.5 5.5 11-11.5" stroke-width="3" />
    </g>
  </svg>
</template>

<style scoped>
.line {
  stroke: hsl(var(--foreground));
}
.tint {
  fill: color-mix(in srgb, hsl(var(--primary)) 14%, hsl(var(--card)));
}
.mid {
  fill: color-mix(in srgb, hsl(var(--primary)) 45%, hsl(var(--card)));
}
.strong {
  fill: hsl(var(--primary));
}
.on-strong {
  stroke: hsl(var(--primary-foreground));
}
</style>
