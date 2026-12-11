import { LayoutDashboard, NotebookPen, Images, Search, CalendarDays, UsersRound, Megaphone, Kanban, KeyRound, Network, Swords, ClipboardCheck, ChartNoAxesCombined, Globe, TrendingUp, FileBarChart, FolderOpen, Lightbulb, Activity, Settings, Bell } from 'lucide-react'

export const navigation = [
  { title: 'Workspace', items: [
    { label: 'Overview', href: '/', icon: LayoutDashboard },
    { label: 'Content Plan', href: '/content-plan', icon: NotebookPen, children: [
      { label: 'Social Media', href: '/content-plan/social-media', icon: Images },
      { label: 'SEO', href: '/content-plan/seo', icon: Search },
    ] },
    { label: 'Calendar', href: '/calendar', icon: CalendarDays },
    { label: 'Meetings', href: '/meetings', icon: UsersRound },
    { label: 'Campaigns', href: '/campaigns', icon: Megaphone },
    { label: 'Kanban Board', href: '/kanban', icon: Kanban },
    { label: 'Approval Center', href: '/approvals', icon: ClipboardCheck },
    { label: 'Notifications', href: '/notifications', icon: Bell },
  ] },
  { title: 'SEO Management', items: [
    { label: 'Keywords', href: '/keywords', icon: KeyRound },
    { label: 'Topical Authority', href: '/topical-authority', icon: Network },
    { label: 'Competitor Analysis', href: '/competitor-analysis', icon: Swords },
    { label: 'SEO Audit', href: '/seo-audit', icon: ClipboardCheck },
  ] },
  { title: 'Insights', items: [
    { label: 'Social Media Analytics', href: '/social-media-analytics', icon: ChartNoAxesCombined },
    { label: 'Website Analytics', href: '/website-analytics', icon: Globe },
    { label: 'SEO Analytics', href: '/seo-analytics', icon: TrendingUp },
    { label: 'Reports', href: '/reports', icon: FileBarChart },
  ] },
  { title: 'Resources', items: [
    { label: 'Asset Library', href: '/asset-library', icon: FolderOpen },
    { label: 'Ideas & Backlog', href: '/ideas', icon: Lightbulb },
  ] },
  { title: 'Administration', items: [
    { label: 'Team Management', href: '/team', icon: UsersRound },
    { label: 'Project Configuration', href: '/team/catalog', icon: Settings },
    { label: 'Activity Log', href: '/activity', icon: Activity },
    { label: 'Settings', href: '/settings', icon: Settings },
  ] },
]

export const routes = navigation.flatMap(({ title, items }) =>
  items.flatMap((item) => [item, ...('children' in item ? item.children ?? [] : [])]
    .map((item) => ({ ...item, section: title }))))


