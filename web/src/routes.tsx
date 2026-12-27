import { Navigate, redirect, type RouteObject } from "react-router"

import { ChatPage } from "@/chat/page"
import { NewChatPage } from "@/chat/new-page"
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
        element: <NewChatPage />,
      },
      {
        path: "chats",
        element: <ChatsPage />,
        handle: { title: "Übersicht" } satisfies RouteHandle,
      },
      {
        path: "chats/:id",
        loader: ({ params }) => loadChat(params.id!),
        element: <ChatPage />,
        handle: { menu: "chat" } satisfies RouteHandle,
      },
      {
        // Keep old links working.
        path: "conversation/:id",
        loader: ({ params }) => redirect(`/chats/${params.id}`),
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
