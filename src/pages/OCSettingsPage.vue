<script setup>
import { onMounted, nextTick } from 'vue'
import LayoutWithSidebar from '../components/LayoutWithSidebar.vue'
import { useMarkdown } from '../composables/useMarkdown'

const {
  posts, loading, activePost,
  categories, globalSearch, selectPost,
} = useMarkdown('/src/content/oc-settings/')

function jumpToResult(result) {
  selectPost(result.postId)
  nextTick(() => {
    if (result.fullHeadingId) {
      document.getElementById(result.fullHeadingId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  })
}

onMounted(() => {
  if (posts.value.length > 0 && !activePost.value) {
    selectPost(posts.value[0].id)
  }
})
</script>

<template>
  <LayoutWithSidebar
    placeholder="搜索OC设定..."
    :categories="categories"
    :global-search="globalSearch"
    :active-id="activePost?.id"
    @select-post="selectPost"
    @jump="jumpToResult"
  >
    <template #content>
      <div v-if="loading" class="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
        <p class="text-slate-300 text-center py-16">加载中...</p>
      </div>
      <div v-else-if="!activePost" class="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
        <p class="text-slate-300 text-center py-16">什么都没有...</p>
      </div>
      <article
        v-else
        class="bg-white rounded-2xl border border-slate-100 p-6 md:p-10 shadow-sm prose-custom"
        v-html="activePost.html"
      />
    </template>
  </LayoutWithSidebar>
</template>
