import { Navigate, type RouteObject } from "react-router"

import { ConversationPage } from "@/chat/page"
import { NewConversationPage } from "@/chat/new-page"
import { ChatsPage } from "@/chats/page"
import { AppLayout, type RouteHandle } from "@/layout/app-layout"
import { loadChat } from "@/lib/chat"
import { SettingsPage } from "@/settings/page"

export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <Navigate to="/new" replace /> },
      {
        path: "new",
        element: <NewConversationPage />,
      },
      {
        path: "chats",
        element: <ChatsPage />,
        handle: { title: "Übersicht" } satisfies RouteHandle,
      },
      {
        path: "conversation/:id",
        loader: ({ params }) => loadChat(params.id!),
        element: <ConversationPage />,
        handle: { menu: "conversation" } satisfies RouteHandle,
      },
      {
        path: "settings",
        element: <SettingsPage />,
        handle: { title: "Einstellungen" } satisfies RouteHandle,
      },
      { path: "*", element: <Navigate to="/new" replace /> },
    ],
  },
]
