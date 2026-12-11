/* eslint-disable */
// AUTO-GENERATED — DO NOT EDIT
// Run migrations to regenerate.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      analytics_events: {
        Row: {
          anonymous_id: string | null
          app_version: string | null
          id: number
          name: string
          occurred_at: string
          platform: string | null
          properties: NonNullable<Json>
          received_at: string
          session_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          app_version?: string | null
          id?: never
          name: string
          occurred_at?: string
          platform?: string | null
          properties?: NonNullable<Json>
          received_at?: string
          session_id?: string | null
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          app_version?: string | null
          id?: never
          name?: string
          occurred_at?: string
          platform?: string | null
          properties?: NonNullable<Json>
          received_at?: string
          session_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_events_2026_11: {
        Row: {
          anonymous_id: string | null
          app_version: string | null
          id: number
          name: string
          occurred_at: string
          platform: string | null
          properties: NonNullable<Json>
          received_at: string
          session_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          app_version?: string | null
          id?: never
          name: string
          occurred_at?: string
          platform?: string | null
          properties?: NonNullable<Json>
          received_at?: string
          session_id?: string | null
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          app_version?: string | null
          id?: never
          name?: string
          occurred_at?: string
          platform?: string | null
          properties?: NonNullable<Json>
          received_at?: string
          session_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      analytics_events_2026_12: {
        Row: {
          anonymous_id: string | null
          app_version: string | null
          id: number
          name: string
          occurred_at: string
          platform: string | null
          properties: NonNullable<Json>
          received_at: string
          session_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          app_version?: string | null
          id?: never
          name: string
          occurred_at?: string
          platform?: string | null
          properties?: NonNullable<Json>
          received_at?: string
          session_id?: string | null
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          app_version?: string | null
          id?: never
          name?: string
          occurred_at?: string
          platform?: string | null
          properties?: NonNullable<Json>
          received_at?: string
          session_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      analytics_events_default: {
        Row: {
          anonymous_id: string | null
          app_version: string | null
          id: number
          name: string
          occurred_at: string
          platform: string | null
          properties: NonNullable<Json>
          received_at: string
          session_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          app_version?: string | null
          id?: never
          name: string
          occurred_at?: string
          platform?: string | null
          properties?: NonNullable<Json>
          received_at?: string
          session_id?: string | null
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          app_version?: string | null
          id?: never
          name?: string
          occurred_at?: string
          platform?: string | null
          properties?: NonNullable<Json>
          received_at?: string
          session_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      app_releases: {
        Row: {
          apk_url: string
          file_size_bytes: number | null
          git_commit: string | null
          id: string
          is_mandatory: boolean
          min_supported_version: number
          published_at: string
          release_notes: string
          sha256: string | null
          universal_apk_url: string | null
          version_code: number
          version_name: string
        }
        ComputedFields: never
        Insert: {
          apk_url: string
          file_size_bytes?: number | null
          git_commit?: string | null
          id?: string
          is_mandatory?: boolean
          min_supported_version?: number
          published_at?: string
          release_notes?: string
          sha256?: string | null
          universal_apk_url?: string | null
          version_code: number
          version_name: string
        }
        Update: {
          apk_url?: string
          file_size_bytes?: number | null
          git_commit?: string | null
          id?: string
          is_mandatory?: boolean
          min_supported_version?: number
          published_at?: string
          release_notes?: string
          sha256?: string | null
          universal_apk_url?: string | null
          version_code?: number
          version_name?: string
        }
        Relationships: []
      }
      badge_definitions: {
        Row: {
          accent_hex: string
          category: string
          created_at: string
          description: string
          icon_key: string
          id: string
          is_active: boolean
          is_automatic: boolean
          is_numbered: boolean
          max_supply: number | null
          name: string
          rarity: string
          sort_order: number
          subtitle: string
          threshold_kind: string
          threshold_value: number
        }
        ComputedFields: never
        Insert: {
          accent_hex?: string
          category: string
          created_at?: string
          description: string
          icon_key?: string
          id: string
          is_active?: boolean
          is_automatic?: boolean
          is_numbered?: boolean
          max_supply?: number | null
          name: string
          rarity?: string
          sort_order?: number
          subtitle?: string
          threshold_kind?: string
          threshold_value?: number
        }
        Update: {
          accent_hex?: string
          category?: string
          created_at?: string
          description?: string
          icon_key?: string
          id?: string
          is_active?: boolean
          is_automatic?: boolean
          is_numbered?: boolean
          max_supply?: number | null
          name?: string
          rarity?: string
          sort_order?: number
          subtitle?: string
          threshold_kind?: string
          threshold_value?: number
        }
        Relationships: []
      }
      blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      book_titles: {
        Row: {
          authors: string[]
          client_key: string | null
          cover_url: string | null
          created_at: string
          external_id: string
          first_publish_year: number | null
          id: string
          isbn13: string | null
          owner_id: string | null
          page_count: number | null
          source: string
          title: string
        }
        ComputedFields: never
        Insert: {
          authors?: string[]
          client_key?: string | null
          cover_url?: string | null
          created_at?: string
          external_id: string
          first_publish_year?: number | null
          id?: string
          isbn13?: string | null
          owner_id?: string | null
          page_count?: number | null
          source?: string
          title: string
        }
        Update: {
          authors?: string[]
          client_key?: string | null
          cover_url?: string | null
          created_at?: string
          external_id?: string
          first_publish_year?: number | null
          id?: string
          isbn13?: string | null
          owner_id?: string | null
          page_count?: number | null
          source?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "book_titles_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_provider_state: {
        Row: {
          consecutive_failures: number
          disabled_reason: string | null
          last_attempt_at: string | null
          last_failure_at: string | null
          last_success_at: string | null
          provider_id: string
          rate_limited_until: string | null
          total_items_written: number
          total_requests: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          consecutive_failures?: number
          disabled_reason?: string | null
          last_attempt_at?: string | null
          last_failure_at?: string | null
          last_success_at?: string | null
          provider_id: string
          rate_limited_until?: string | null
          total_items_written?: number
          total_requests?: number
          updated_at?: string
        }
        Update: {
          consecutive_failures?: number
          disabled_reason?: string | null
          last_attempt_at?: string | null
          last_failure_at?: string | null
          last_success_at?: string | null
          provider_id?: string
          rate_limited_until?: string | null
          total_items_written?: number
          total_requests?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_provider_state_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: true
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_rank_snapshots: {
        Row: {
          computed_at: string
          lifecycle: Database["public"]["Enums"]["catalog_lifecycle"]
          rank: number
          score: number
          title_id: string
          window_end: string
          window_start: string
          world: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          lifecycle: Database["public"]["Enums"]["catalog_lifecycle"]
          rank: number
          score: number
          title_id: string
          window_end: string
          window_start: string
          world: string
        }
        Update: {
          computed_at?: string
          lifecycle?: Database["public"]["Enums"]["catalog_lifecycle"]
          rank?: number
          score?: number
          title_id?: string
          window_end?: string
          window_start?: string
          world?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_rank_snapshots_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_rank_snapshots_world_fkey"
            columns: ["world"]
            isOneToOne: false
            referencedRelation: "worlds"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_sync_runs: {
        Row: {
          error: string | null
          finished_at: string | null
          id: string
          idempotency_key: string
          items_missing: number
          items_seen: number
          items_unchanged: number
          items_written: number
          job: string
          provider_id: string
          provider_requests: number
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key: string
          items_missing?: number
          items_seen?: number
          items_unchanged?: number
          items_written?: number
          job: string
          provider_id: string
          provider_requests?: number
          started_at?: string
          status?: string
        }
        Update: {
          error?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key?: string
          items_missing?: number
          items_seen?: number
          items_unchanged?: number
          items_written?: number
          job?: string
          provider_id?: string
          provider_requests?: number
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_sync_runs_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
        ]
      }
      ci_build_vault: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      collection_follows: {
        Row: {
          collection_id: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          collection_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          collection_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_follows_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_follows_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_items: {
        Row: {
          added_at: string
          collection_id: string
          note: string | null
          position: number
          title_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          collection_id: string
          note?: string | null
          position?: number
          title_id: string
        }
        Update: {
          added_at?: string
          collection_id?: string
          note?: string | null
          position?: number
          title_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_items_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_items_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
        ]
      }
      collections: {
        Row: {
          created_at: string
          description: string | null
          follower_count: number
          id: string
          item_count: number
          owner_id: string
          title: string
          updated_at: string
          visibility: Database["public"]["Enums"]["visibility"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          follower_count?: number
          id?: string
          item_count?: number
          owner_id: string
          title: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["visibility"]
        }
        Update: {
          created_at?: string
          description?: string | null
          follower_count?: number
          id?: string
          item_count?: number
          owner_id?: string
          title?: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "collections_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          cried_count: number
          deleted_at: string | null
          edited_at: string | null
          furious_count: number
          hidden_at: string | null
          id: string
          laughed_count: number
          loved_count: number
          parent_id: string | null
          post_id: string
          reply_to_user_id: string | null
          screamed_count: number
          spoiler: Database["public"]["Enums"]["spoiler_level"]
          state: Database["public"]["Enums"]["content_state"]
          swooned_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          cried_count?: number
          deleted_at?: string | null
          edited_at?: string | null
          furious_count?: number
          hidden_at?: string | null
          id?: string
          laughed_count?: number
          loved_count?: number
          parent_id?: string | null
          post_id: string
          reply_to_user_id?: string | null
          screamed_count?: number
          spoiler?: Database["public"]["Enums"]["spoiler_level"]
          state?: Database["public"]["Enums"]["content_state"]
          swooned_count?: number
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          cried_count?: number
          deleted_at?: string | null
          edited_at?: string | null
          furious_count?: number
          hidden_at?: string | null
          id?: string
          laughed_count?: number
          loved_count?: number
          parent_id?: string | null
          post_id?: string
          reply_to_user_id?: string | null
          screamed_count?: number
          spoiler?: Database["public"]["Enums"]["spoiler_level"]
          state?: Database["public"]["Enums"]["content_state"]
          swooned_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_reply_to_user_id_fkey"
            columns: ["reply_to_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      communities: {
        Row: {
          cover_tone: string
          cover_url: string | null
          created_at: string
          description: string
          drama_id: string | null
          fandom: string
          id: string
          is_locked: boolean
          is_official: boolean
          join_policy: string
          member_count: number
          name: string
          owner_id: string | null
          post_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cover_tone?: string
          cover_url?: string | null
          created_at?: string
          description?: string
          drama_id?: string | null
          fandom: string
          id?: string
          is_locked?: boolean
          is_official?: boolean
          join_policy?: string
          member_count?: number
          name: string
          owner_id?: string | null
          post_count?: number
          updated_at?: string
        }
        Update: {
          cover_tone?: string
          cover_url?: string | null
          created_at?: string
          description?: string
          drama_id?: string | null
          fandom?: string
          id?: string
          is_locked?: boolean
          is_official?: boolean
          join_policy?: string
          member_count?: number
          name?: string
          owner_id?: string | null
          post_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "communities_drama_id_fkey"
            columns: ["drama_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communities_fandom_fkey"
            columns: ["fandom"]
            isOneToOne: false
            referencedRelation: "worlds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communities_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_members: {
        Row: {
          community_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          note: string | null
          role: string
          status: Database["public"]["Enums"]["membership_status"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          community_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          note?: string | null
          role?: string
          status?: Database["public"]["Enums"]["membership_status"]
          user_id: string
        }
        Update: {
          community_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          note?: string | null
          role?: string
          status?: Database["public"]["Enums"]["membership_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_members_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      direct_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          message_type: string
          read_at: string | null
          recipient_id: string
          rich_content: Json | null
          sender_id: string
          shared_drama_id: string | null
          shared_post_id: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          message_type?: string
          read_at?: string | null
          recipient_id: string
          rich_content?: Json | null
          sender_id: string
          shared_drama_id?: string | null
          shared_post_id?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          message_type?: string
          read_at?: string | null
          recipient_id?: string
          rich_content?: Json | null
          sender_id?: string
          shared_drama_id?: string | null
          shared_post_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "direct_messages_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "direct_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "direct_messages_shared_post_id_fkey"
            columns: ["shared_post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          id: string
          requester_id: string
          status: string
          target_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          id?: string
          requester_id: string
          status?: string
          target_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          id?: string
          requester_id?: string
          status?: string
          target_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "follow_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follow_requests_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      follows: {
        Row: {
          created_at: string
          follower_id: string
          target_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          follower_id: string
          target_id: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          target_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follows_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hallyu_event_rsvps: {
        Row: {
          created_at: string
          event_id: string
          prediction_choice: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          prediction_choice?: number | null
          user_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          prediction_choice?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hallyu_event_rsvps_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "hallyu_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallyu_event_rsvps_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hallyu_events: {
        Row: {
          cover_url: string | null
          created_at: string
          description: string
          ends_at: string
          episode: number | null
          event_kind: string
          host_id: string | null
          id: string
          is_featured: boolean
          prediction_options: NonNullable<Json>
          prediction_question: string | null
          rsvp_count: number
          season: number | null
          starts_at: string
          subtitle: string | null
          title: string
          title_id: string | null
          world: string
        }
        ComputedFields: never
        Insert: {
          cover_url?: string | null
          created_at?: string
          description?: string
          ends_at: string
          episode?: number | null
          event_kind?: string
          host_id?: string | null
          id?: string
          is_featured?: boolean
          prediction_options?: NonNullable<Json>
          prediction_question?: string | null
          rsvp_count?: number
          season?: number | null
          starts_at: string
          subtitle?: string | null
          title: string
          title_id?: string | null
          world?: string
        }
        Update: {
          cover_url?: string | null
          created_at?: string
          description?: string
          ends_at?: string
          episode?: number | null
          event_kind?: string
          host_id?: string | null
          id?: string
          is_featured?: boolean
          prediction_options?: NonNullable<Json>
          prediction_question?: string | null
          rsvp_count?: number
          season?: number | null
          starts_at?: string
          subtitle?: string | null
          title?: string
          title_id?: string | null
          world?: string
        }
        Relationships: [
          {
            foreignKeyName: "hallyu_events_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallyu_events_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
        ]
      }
      hallyu_operator_audit: {
        Row: {
          action: string
          actor_profile_id: string | null
          actor_type: string
          created_at: string
          details: NonNullable<Json>
          id: number
          outcome: string
          resource_id: string | null
          resource_type: string | null
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_profile_id?: string | null
          actor_type: string
          created_at?: string
          details?: NonNullable<Json>
          id?: never
          outcome: string
          resource_id?: string | null
          resource_type?: string | null
          task_id?: string | null
        }
        Update: {
          action?: string
          actor_profile_id?: string | null
          actor_type?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: never
          outcome?: string
          resource_id?: string | null
          resource_type?: string | null
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hallyu_operator_audit_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallyu_operator_audit_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "hallyu_operator_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      hallyu_operator_config: {
        Row: {
          active_provider: string
          apinex_model: string
          coarena_model: string
          id: boolean
          policy: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active_provider?: string
          apinex_model?: string
          coarena_model?: string
          id?: boolean
          policy?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active_provider?: string
          apinex_model?: string
          coarena_model?: string
          id?: boolean
          policy?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hallyu_operator_config_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hallyu_operator_conversations: {
        Row: {
          channel_type: string
          created_at: string
          external_thread_id: string | null
          id: string
          member_profile_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel_type: string
          created_at?: string
          external_thread_id?: string | null
          id?: string
          member_profile_id?: string | null
          updated_at?: string
        }
        Update: {
          channel_type?: string
          created_at?: string
          external_thread_id?: string | null
          id?: string
          member_profile_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hallyu_operator_conversations_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      hallyu_operator_events: {
        Row: {
          actor_profile_id: string | null
          conversation_id: string | null
          destination_id: string | null
          destination_type: string | null
          event_type: string
          external_event_id: string
          id: string
          payload: NonNullable<Json>
          processed_at: string | null
          received_at: string
          source: string
        }
        ComputedFields: never
        Insert: {
          actor_profile_id?: string | null
          conversation_id?: string | null
          destination_id?: string | null
          destination_type?: string | null
          event_type: string
          external_event_id: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
          source: string
        }
        Update: {
          actor_profile_id?: string | null
          conversation_id?: string | null
          destination_id?: string | null
          destination_type?: string | null
          event_type?: string
          external_event_id?: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "hallyu_operator_events_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallyu_operator_events_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "hallyu_operator_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      hallyu_operator_provider_usage: {
        Row: {
          cost_is_estimate: boolean
          created_at: string
          error_code: string | null
          estimated_cost: number | null
          id: number
          input_tokens: number | null
          latency_ms: number | null
          model: string
          outcome: string
          output_tokens: number | null
          provider: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          cost_is_estimate?: boolean
          created_at?: string
          error_code?: string | null
          estimated_cost?: number | null
          id?: never
          input_tokens?: number | null
          latency_ms?: number | null
          model: string
          outcome: string
          output_tokens?: number | null
          provider: string
          task_id?: string | null
        }
        Update: {
          cost_is_estimate?: boolean
          created_at?: string
          error_code?: string | null
          estimated_cost?: number | null
          id?: never
          input_tokens?: number | null
          latency_ms?: number | null
          model?: string
          outcome?: string
          output_tokens?: number | null
          provider?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hallyu_operator_provider_usage_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "hallyu_operator_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      hallyu_operator_public_reply_map: {
        Row: {
          created_at: string
          mentioned_comment_id: string
          reply_comment_id: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          mentioned_comment_id: string
          reply_comment_id: string
          task_id?: string | null
        }
        Update: {
          created_at?: string
          mentioned_comment_id?: string
          reply_comment_id?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hallyu_operator_public_reply_map_mentioned_comment_id_fkey"
            columns: ["mentioned_comment_id"]
            isOneToOne: true
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallyu_operator_public_reply_map_reply_comment_id_fkey"
            columns: ["reply_comment_id"]
            isOneToOne: true
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallyu_operator_public_reply_map_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "hallyu_operator_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      hallyu_operator_reply_map: {
        Row: {
          created_at: string
          inbound_message_id: string
          outbound_message_id: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          inbound_message_id: string
          outbound_message_id: string
          task_id?: string | null
        }
        Update: {
          created_at?: string
          inbound_message_id?: string
          outbound_message_id?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hallyu_operator_reply_map_inbound_message_id_fkey"
            columns: ["inbound_message_id"]
            isOneToOne: true
            referencedRelation: "direct_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallyu_operator_reply_map_outbound_message_id_fkey"
            columns: ["outbound_message_id"]
            isOneToOne: true
            referencedRelation: "direct_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallyu_operator_reply_map_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "hallyu_operator_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      hallyu_operator_tasks: {
        Row: {
          attempt_count: number
          available_at: string
          conversation_id: string | null
          created_at: string
          destination_id: string | null
          destination_type: string | null
          error_code: string | null
          error_detail: string | null
          finished_at: string | null
          id: string
          idempotency_key: string
          input: NonNullable<Json>
          lease_expires_at: string | null
          lease_owner: string | null
          max_attempts: number
          model: string | null
          provider: string | null
          requester_profile_id: string | null
          result: Json | null
          source_event_id: string | null
          status: string
          task_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          available_at?: string
          conversation_id?: string | null
          created_at?: string
          destination_id?: string | null
          destination_type?: string | null
          error_code?: string | null
          error_detail?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key: string
          input?: NonNullable<Json>
          lease_expires_at?: string | null
          lease_owner?: string | null
          max_attempts?: number
          model?: string | null
          provider?: string | null
          requester_profile_id?: string | null
          result?: Json | null
          source_event_id?: string | null
          status?: string
          task_type: string
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          available_at?: string
          conversation_id?: string | null
          created_at?: string
          destination_id?: string | null
          destination_type?: string | null
          error_code?: string | null
          error_detail?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key?: string
          input?: NonNullable<Json>
          lease_expires_at?: string | null
          lease_owner?: string | null
          max_attempts?: number
          model?: string | null
          provider?: string | null
          requester_profile_id?: string | null
          result?: Json | null
          source_event_id?: string | null
          status?: string
          task_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hallyu_operator_task_source_event_fk"
            columns: ["source_event_id"]
            isOneToOne: false
            referencedRelation: "hallyu_operator_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallyu_operator_tasks_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "hallyu_operator_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallyu_operator_tasks_requester_profile_id_fkey"
            columns: ["requester_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      job_runs: {
        Row: {
          attempt: number
          duration_ms: number | null
          error: string | null
          finished_at: string | null
          id: string
          items_processed: number
          job: string
          run_key: string
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempt?: number
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          items_processed?: number
          job: string
          run_key: string
          started_at?: string
          status?: string
        }
        Update: {
          attempt?: number
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          items_processed?: number
          job?: string
          run_key?: string
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      media_removal_queue: {
        Row: {
          attempts: number
          created_at: string
          last_error: string | null
          path: string
          reason: Database["public"]["Enums"]["media_removal_reason"]
          requested_by: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          last_error?: string | null
          path: string
          reason: Database["public"]["Enums"]["media_removal_reason"]
          requested_by?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string
          last_error?: string | null
          path?: string
          reason?: Database["public"]["Enums"]["media_removal_reason"]
          requested_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "media_removal_queue_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      media_uploads: {
        Row: {
          byte_size: number | null
          content_type: string | null
          created_at: string
          duration_ms: number | null
          error: string | null
          expires_at: string
          height: number | null
          id: string
          kind: string
          post_id: string | null
          post_media_id: string | null
          poster_path: string | null
          state: Database["public"]["Enums"]["media_state"]
          storage_path: string
          updated_at: string
          user_id: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          byte_size?: number | null
          content_type?: string | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          expires_at?: string
          height?: number | null
          id?: string
          kind?: string
          post_id?: string | null
          post_media_id?: string | null
          poster_path?: string | null
          state?: Database["public"]["Enums"]["media_state"]
          storage_path: string
          updated_at?: string
          user_id: string
          width?: number | null
        }
        Update: {
          byte_size?: number | null
          content_type?: string | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          expires_at?: string
          height?: number | null
          id?: string
          kind?: string
          post_id?: string | null
          post_media_id?: string | null
          poster_path?: string | null
          state?: Database["public"]["Enums"]["media_state"]
          storage_path?: string
          updated_at?: string
          user_id?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "media_uploads_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_uploads_post_media_id_fkey"
            columns: ["post_media_id"]
            isOneToOne: false
            referencedRelation: "post_media"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_uploads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_actions: {
        Row: {
          action: Database["public"]["Enums"]["moderation_action_kind"]
          actor_handle: string | null
          actor_id: string | null
          created_at: string
          detail: NonNullable<Json>
          id: string
          reason: string | null
          report_id: string | null
          reverses_id: string | null
          target_id: string
          target_type: Database["public"]["Enums"]["moderation_target"]
        }
        ComputedFields: never
        Insert: {
          action: Database["public"]["Enums"]["moderation_action_kind"]
          actor_handle?: string | null
          actor_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          reason?: string | null
          report_id?: string | null
          reverses_id?: string | null
          target_id: string
          target_type: Database["public"]["Enums"]["moderation_target"]
        }
        Update: {
          action?: Database["public"]["Enums"]["moderation_action_kind"]
          actor_handle?: string | null
          actor_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          reason?: string | null
          report_id?: string | null
          reverses_id?: string | null
          target_id?: string
          target_type?: Database["public"]["Enums"]["moderation_target"]
        }
        Relationships: [
          {
            foreignKeyName: "moderation_actions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_actions_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_actions_reverses_id_fkey"
            columns: ["reverses_id"]
            isOneToOne: false
            referencedRelation: "moderation_actions"
            referencedColumns: ["id"]
          },
        ]
      }
      mutes: {
        Row: {
          created_at: string
          id: string
          muted_title_id: string | null
          muted_user_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          muted_title_id?: string | null
          muted_user_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          muted_title_id?: string | null
          muted_user_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mutes_muted_title_id_fkey"
            columns: ["muted_title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mutes_muted_user_id_fkey"
            columns: ["muted_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mutes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      nari_chat_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          model: string | null
          role: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          model?: string | null
          role: string
          thread_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          model?: string | null
          role?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "nari_chat_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "nari_chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      nari_chat_threads: {
        Row: {
          created_at: string
          id: string
          model: string | null
          owner_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          model?: string | null
          owner_id: string
          title?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          model?: string | null
          owner_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "nari_chat_threads_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_deliveries: {
        Row: {
          attempt: number
          created_at: string
          id: string
          last_error: string | null
          next_attempt_at: string
          notification_id: string
          provider: string | null
          provider_message_id: string | null
          push_token_id: string
          sent_at: string | null
          status: Database["public"]["Enums"]["delivery_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt?: number
          created_at?: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          notification_id: string
          provider?: string | null
          provider_message_id?: string | null
          push_token_id: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["delivery_status"]
          updated_at?: string
        }
        Update: {
          attempt?: number
          created_at?: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          notification_id?: string
          provider?: string | null
          provider_message_id?: string | null
          push_token_id?: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["delivery_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_push_token_id_fkey"
            columns: ["push_token_id"]
            isOneToOne: false
            referencedRelation: "push_tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_ids: string[]
          body: string | null
          coalesce_count: number
          collection_id: string | null
          comment_id: string | null
          community_id: string | null
          created_at: string
          dedupe_key: string | null
          deep_link: string | null
          episode: number | null
          expires_at: string | null
          group: Database["public"]["Enums"]["notification_group"]
          id: string
          kind: Database["public"]["Enums"]["notification_kind"]
          post_id: string | null
          read_at: string | null
          recipient_id: string
          scheduled_for: string
          title: string | null
          title_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_ids?: string[]
          body?: string | null
          coalesce_count?: number
          collection_id?: string | null
          comment_id?: string | null
          community_id?: string | null
          created_at?: string
          dedupe_key?: string | null
          deep_link?: string | null
          episode?: number | null
          expires_at?: string | null
          group?: Database["public"]["Enums"]["notification_group"]
          id?: string
          kind: Database["public"]["Enums"]["notification_kind"]
          post_id?: string | null
          read_at?: string | null
          recipient_id: string
          scheduled_for?: string
          title?: string | null
          title_id?: string | null
        }
        Update: {
          actor_ids?: string[]
          body?: string | null
          coalesce_count?: number
          collection_id?: string | null
          comment_id?: string | null
          community_id?: string | null
          created_at?: string
          dedupe_key?: string | null
          deep_link?: string | null
          episode?: number | null
          expires_at?: string | null
          group?: Database["public"]["Enums"]["notification_group"]
          id?: string
          kind?: Database["public"]["Enums"]["notification_kind"]
          post_id?: string | null
          read_at?: string | null
          recipient_id?: string
          scheduled_for?: string
          title?: string | null
          title_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_acceptance_run: {
        Row: {
          created_at: string
          finished_at: string | null
          fixture_user_ids: string[]
          id: string
          report: Json | null
          state: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          finished_at?: string | null
          fixture_user_ids?: string[]
          id: string
          report?: Json | null
          state: string
        }
        Update: {
          created_at?: string
          finished_at?: string | null
          fixture_user_ids?: string[]
          id?: string
          report?: Json | null
          state?: string
        }
        Relationships: []
      }
      operator_approval: {
        Row: {
          action: string
          consumed_at: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          expires_at: string
          id: string
          note: string | null
          payload: NonNullable<Json>
          requested_by: string | null
          required_role: string
          status: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          consumed_at?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at?: string
          id?: string
          note?: string | null
          payload?: NonNullable<Json>
          requested_by?: string | null
          required_role?: string
          status?: string
          task_id?: string | null
        }
        Update: {
          action?: string
          consumed_at?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at?: string
          id?: string
          note?: string | null
          payload?: NonNullable<Json>
          requested_by?: string | null
          required_role?: string
          status?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "operator_approval_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_approval_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_approval_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "operator_task"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_audit: {
        Row: {
          action: string
          actor_profile_id: string | null
          actor_type: string
          created_at: string
          details: NonNullable<Json>
          id: number
          outcome: string
          resource_id: string | null
          resource_type: string | null
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_profile_id?: string | null
          actor_type?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: number
          outcome: string
          resource_id?: string | null
          resource_type?: string | null
          task_id?: string | null
        }
        Update: {
          action?: string
          actor_profile_id?: string | null
          actor_type?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: number
          outcome?: string
          resource_id?: string | null
          resource_type?: string | null
          task_id?: string | null
        }
        Relationships: []
      }
      operator_campaign: {
        Row: {
          approved_by: string | null
          ballot_month: string | null
          cadence: string | null
          campaign_type: string
          closing_post_id: string | null
          created_at: string
          description: string
          ends_at: string | null
          id: string
          kind: string
          linked_event_id: string | null
          moderation_rules: string | null
          name: string
          objective: string
          payload: NonNullable<Json>
          post_id: string | null
          requires_approval: boolean
          rules: string | null
          starts_at: string | null
          status: string
          summary_report: string | null
          target_surfaces: string[]
          timezone: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          ballot_month?: string | null
          cadence?: string | null
          campaign_type?: string
          closing_post_id?: string | null
          created_at?: string
          description?: string
          ends_at?: string | null
          id?: string
          kind: string
          linked_event_id?: string | null
          moderation_rules?: string | null
          name: string
          objective?: string
          payload?: NonNullable<Json>
          post_id?: string | null
          requires_approval?: boolean
          rules?: string | null
          starts_at?: string | null
          status?: string
          summary_report?: string | null
          target_surfaces?: string[]
          timezone?: string
          updated_at?: string
          version?: number
        }
        Update: {
          approved_by?: string | null
          ballot_month?: string | null
          cadence?: string | null
          campaign_type?: string
          closing_post_id?: string | null
          created_at?: string
          description?: string
          ends_at?: string | null
          id?: string
          kind?: string
          linked_event_id?: string | null
          moderation_rules?: string | null
          name?: string
          objective?: string
          payload?: NonNullable<Json>
          post_id?: string | null
          requires_approval?: boolean
          rules?: string | null
          starts_at?: string | null
          status?: string
          summary_report?: string | null
          target_surfaces?: string[]
          timezone?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "operator_campaign_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_campaign_closing_post_id_fkey"
            columns: ["closing_post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_campaign_linked_event_id_fkey"
            columns: ["linked_event_id"]
            isOneToOne: false
            referencedRelation: "hallyu_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_campaign_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_campaign_action: {
        Row: {
          approved_at: string
          approved_by: string | null
          body: string
          campaign_id: string
          error_code: string | null
          finished_at: string | null
          id: string
          occurrence: number
          post_id: string | null
          repeat_days: number
          run_at: string
          series_id: string
          status: string
          timezone: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string
          approved_by?: string | null
          body: string
          campaign_id: string
          error_code?: string | null
          finished_at?: string | null
          id?: string
          occurrence: number
          post_id?: string | null
          repeat_days: number
          run_at: string
          series_id: string
          status?: string
          timezone: string
        }
        Update: {
          approved_at?: string
          approved_by?: string | null
          body?: string
          campaign_id?: string
          error_code?: string | null
          finished_at?: string | null
          id?: string
          occurrence?: number
          post_id?: string | null
          repeat_days?: number
          run_at?: string
          series_id?: string
          status?: string
          timezone?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_campaign_action_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_campaign_action_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "operator_campaign"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_campaign_action_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_constitution: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          version: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          version: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_constitution_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_conversation: {
        Row: {
          allow_failover: boolean
          channel: string
          created_at: string
          external_thread_id: string | null
          id: string
          last_inbound_at: string | null
          last_outbound_at: string | null
          member_profile_id: string | null
          preferred_model: string | null
          preferred_provider: string | null
          routing_mode: string
          staff_profile_id: string | null
          status: string
          subject: string | null
          updated_at: string
          voice_reply_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          allow_failover?: boolean
          channel: string
          created_at?: string
          external_thread_id?: string | null
          id?: string
          last_inbound_at?: string | null
          last_outbound_at?: string | null
          member_profile_id?: string | null
          preferred_model?: string | null
          preferred_provider?: string | null
          routing_mode?: string
          staff_profile_id?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
          voice_reply_enabled?: boolean
        }
        Update: {
          allow_failover?: boolean
          channel?: string
          created_at?: string
          external_thread_id?: string | null
          id?: string
          last_inbound_at?: string | null
          last_outbound_at?: string | null
          member_profile_id?: string | null
          preferred_model?: string | null
          preferred_provider?: string | null
          routing_mode?: string
          staff_profile_id?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
          voice_reply_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "operator_conversation_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_conversation_preferred_provider_fkey"
            columns: ["preferred_provider"]
            isOneToOne: false
            referencedRelation: "operator_provider"
            referencedColumns: ["provider"]
          },
          {
            foreignKeyName: "operator_conversation_staff_profile_id_fkey"
            columns: ["staff_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_event: {
        Row: {
          actor_profile_id: string | null
          conversation_id: string | null
          destination_id: string | null
          destination_type: string | null
          event_type: string
          external_event_id: string | null
          id: string
          idempotency_key: string
          payload: NonNullable<Json>
          processed_at: string | null
          received_at: string
          source: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_profile_id?: string | null
          conversation_id?: string | null
          destination_id?: string | null
          destination_type?: string | null
          event_type: string
          external_event_id?: string | null
          id?: string
          idempotency_key: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
          source: string
          task_id?: string | null
        }
        Update: {
          actor_profile_id?: string | null
          conversation_id?: string | null
          destination_id?: string | null
          destination_type?: string | null
          event_type?: string
          external_event_id?: string | null
          id?: string
          idempotency_key?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
          source?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "operator_event_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_event_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "operator_conversation"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_knowledge: {
        Row: {
          body: string
          id: string
          is_active: boolean
          slug: string
          source_url: string | null
          tags: string[]
          title: string
          updated_at: string
          updated_by: string | null
          version: number
          visibility: string
          world: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          id?: string
          is_active?: boolean
          slug: string
          source_url?: string | null
          tags?: string[]
          title: string
          updated_at?: string
          updated_by?: string | null
          version?: number
          visibility?: string
          world?: string | null
        }
        Update: {
          body?: string
          id?: string
          is_active?: boolean
          slug?: string
          source_url?: string | null
          tags?: string[]
          title?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
          visibility?: string
          world?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "operator_knowledge_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_knowledge_revision: {
        Row: {
          body: string
          created_at: string
          edited_by: string | null
          id: string
          is_active: boolean
          knowledge_id: string
          source_url: string | null
          tags: string[]
          title: string
          version: number
          visibility: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          edited_by?: string | null
          id?: string
          is_active: boolean
          knowledge_id: string
          source_url?: string | null
          tags: string[]
          title: string
          version: number
          visibility: string
        }
        Update: {
          body?: string
          created_at?: string
          edited_by?: string | null
          id?: string
          is_active?: boolean
          knowledge_id?: string
          source_url?: string | null
          tags?: string[]
          title?: string
          version?: number
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_knowledge_revision_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_knowledge_revision_knowledge_id_fkey"
            columns: ["knowledge_id"]
            isOneToOne: false
            referencedRelation: "operator_knowledge"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_memory: {
        Row: {
          archived_at: string | null
          category: string
          confidence: number | null
          confirmed_by_owner: boolean
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          key: string
          provenance: NonNullable<Json>
          scope: string
          scope_id: string | null
          source: string | null
          updated_at: string
          value: NonNullable<Json>
          visibility: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          category?: string
          confidence?: number | null
          confirmed_by_owner?: boolean
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          key: string
          provenance?: NonNullable<Json>
          scope: string
          scope_id?: string | null
          source?: string | null
          updated_at?: string
          value: NonNullable<Json>
          visibility?: string
        }
        Update: {
          archived_at?: string | null
          category?: string
          confidence?: number | null
          confirmed_by_owner?: boolean
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          key?: string
          provenance?: NonNullable<Json>
          scope?: string
          scope_id?: string | null
          source?: string | null
          updated_at?: string
          value?: NonNullable<Json>
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_memory_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_message: {
        Row: {
          author_profile_id: string | null
          author_type: string
          body: string
          conversation_id: string
          created_at: string
          delivery_status: string
          direction: string
          external_message_id: string | null
          id: string
          meta: NonNullable<Json>
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          author_profile_id?: string | null
          author_type?: string
          body: string
          conversation_id: string
          created_at?: string
          delivery_status?: string
          direction: string
          external_message_id?: string | null
          id?: string
          meta?: NonNullable<Json>
          task_id?: string | null
        }
        Update: {
          author_profile_id?: string | null
          author_type?: string
          body?: string
          conversation_id?: string
          created_at?: string
          delivery_status?: string
          direction?: string
          external_message_id?: string | null
          id?: string
          meta?: NonNullable<Json>
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "operator_message_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_message_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "operator_conversation"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_model: {
        Row: {
          avg_latency_ms: number | null
          context_window: number
          cost_tier: string
          created_at: string
          default_reasoning_effort: string | null
          enabled: boolean
          health_reason: string | null
          health_status: string
          id: string
          is_default: boolean
          known_substitution_target: string | null
          label: string
          last_verified_at: string | null
          max_output_tokens: number
          metadata: NonNullable<Json>
          model_id: string
          provider_id: string
          route_key: string
          rpm_limit: number | null
          sort_order: number
          supports_audio: boolean
          supports_json: boolean
          supports_reasoning: boolean
          supports_streaming: boolean
          supports_tools: boolean
          supports_vision: boolean
          tier: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avg_latency_ms?: number | null
          context_window?: number
          cost_tier?: string
          created_at?: string
          default_reasoning_effort?: string | null
          enabled?: boolean
          health_reason?: string | null
          health_status?: string
          id?: string
          is_default?: boolean
          known_substitution_target?: string | null
          label: string
          last_verified_at?: string | null
          max_output_tokens?: number
          metadata?: NonNullable<Json>
          model_id: string
          provider_id: string
          route_key: string
          rpm_limit?: number | null
          sort_order?: number
          supports_audio?: boolean
          supports_json?: boolean
          supports_reasoning?: boolean
          supports_streaming?: boolean
          supports_tools?: boolean
          supports_vision?: boolean
          tier?: string
          updated_at?: string
        }
        Update: {
          avg_latency_ms?: number | null
          context_window?: number
          cost_tier?: string
          created_at?: string
          default_reasoning_effort?: string | null
          enabled?: boolean
          health_reason?: string | null
          health_status?: string
          id?: string
          is_default?: boolean
          known_substitution_target?: string | null
          label?: string
          last_verified_at?: string | null
          max_output_tokens?: number
          metadata?: NonNullable<Json>
          model_id?: string
          provider_id?: string
          route_key?: string
          rpm_limit?: number | null
          sort_order?: number
          supports_audio?: boolean
          supports_json?: boolean
          supports_reasoning?: boolean
          supports_streaming?: boolean
          supports_tools?: boolean
          supports_vision?: boolean
          tier?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_model_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "operator_provider"
            referencedColumns: ["provider"]
          },
        ]
      }
      operator_moderation_case: {
        Row: {
          action_taken: string | null
          appeal_status: string
          confidence: number | null
          created_at: string
          decided_by: string | null
          decision: string
          evidence: NonNullable<Json>
          id: string
          moderation_action_id: string | null
          report_id: string | null
          rule_code: string
          rule_text: string | null
          target_id: string
          target_type: string
          task_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action_taken?: string | null
          appeal_status?: string
          confidence?: number | null
          created_at?: string
          decided_by?: string | null
          decision: string
          evidence?: NonNullable<Json>
          id?: string
          moderation_action_id?: string | null
          report_id?: string | null
          rule_code: string
          rule_text?: string | null
          target_id: string
          target_type: string
          task_id?: string | null
          updated_at?: string
        }
        Update: {
          action_taken?: string | null
          appeal_status?: string
          confidence?: number | null
          created_at?: string
          decided_by?: string | null
          decision?: string
          evidence?: NonNullable<Json>
          id?: string
          moderation_action_id?: string | null
          report_id?: string | null
          rule_code?: string
          rule_text?: string | null
          target_id?: string
          target_type?: string
          task_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_moderation_case_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_moderation_case_moderation_action_id_fkey"
            columns: ["moderation_action_id"]
            isOneToOne: false
            referencedRelation: "moderation_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_moderation_case_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_moderation_case_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "operator_task"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_notification_run: {
        Row: {
          audience: string
          audience_filter: NonNullable<Json>
          body: string
          created_at: string
          delivered_count: number | null
          failed_count: number | null
          finished_at: string | null
          id: string
          kind: Database["public"]["Enums"]["notification_kind"]
          status: string
          target_count: number | null
          task_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          audience_filter?: NonNullable<Json>
          body: string
          created_at?: string
          delivered_count?: number | null
          failed_count?: number | null
          finished_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["notification_kind"]
          status?: string
          target_count?: number | null
          task_id?: string | null
          title: string
        }
        Update: {
          audience?: string
          audience_filter?: NonNullable<Json>
          body?: string
          created_at?: string
          delivered_count?: number | null
          failed_count?: number | null
          finished_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["notification_kind"]
          status?: string
          target_count?: number | null
          task_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_notification_run_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "operator_task"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_policy: {
        Row: {
          approval_required: string[]
          autonomy: NonNullable<Json>
          id: boolean
          moderation: NonNullable<Json>
          notifications: NonNullable<Json>
          providers: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          approval_required?: string[]
          autonomy?: NonNullable<Json>
          id?: boolean
          moderation?: NonNullable<Json>
          notifications?: NonNullable<Json>
          providers?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          approval_required?: string[]
          autonomy?: NonNullable<Json>
          id?: boolean
          moderation?: NonNullable<Json>
          notifications?: NonNullable<Json>
          providers?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "operator_policy_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_post_draft: {
        Row: {
          approval_id: string | null
          author_id: string
          body: string
          conversation_id: string | null
          created_at: string
          created_by_task_id: string | null
          duplicate_warning: string | null
          hashtags: string[]
          id: string
          media_refs: NonNullable<Json>
          poll_options: string[]
          poll_question: string | null
          post_type: Database["public"]["Enums"]["post_type"]
          published_at: string | null
          published_post_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          source_refs: NonNullable<Json>
          spoiler: Database["public"]["Enums"]["spoiler_level"]
          status: string
          title: string | null
          title_id: string | null
          updated_at: string
          world: string | null
        }
        ComputedFields: never
        Insert: {
          approval_id?: string | null
          author_id: string
          body: string
          conversation_id?: string | null
          created_at?: string
          created_by_task_id?: string | null
          duplicate_warning?: string | null
          hashtags?: string[]
          id?: string
          media_refs?: NonNullable<Json>
          poll_options?: string[]
          poll_question?: string | null
          post_type?: Database["public"]["Enums"]["post_type"]
          published_at?: string | null
          published_post_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_refs?: NonNullable<Json>
          spoiler?: Database["public"]["Enums"]["spoiler_level"]
          status?: string
          title?: string | null
          title_id?: string | null
          updated_at?: string
          world?: string | null
        }
        Update: {
          approval_id?: string | null
          author_id?: string
          body?: string
          conversation_id?: string | null
          created_at?: string
          created_by_task_id?: string | null
          duplicate_warning?: string | null
          hashtags?: string[]
          id?: string
          media_refs?: NonNullable<Json>
          poll_options?: string[]
          poll_question?: string | null
          post_type?: Database["public"]["Enums"]["post_type"]
          published_at?: string | null
          published_post_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_refs?: NonNullable<Json>
          spoiler?: Database["public"]["Enums"]["spoiler_level"]
          status?: string
          title?: string | null
          title_id?: string | null
          updated_at?: string
          world?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "operator_post_draft_approval_id_fkey"
            columns: ["approval_id"]
            isOneToOne: false
            referencedRelation: "operator_approval"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_post_draft_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_post_draft_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "operator_conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_post_draft_created_by_task_id_fkey"
            columns: ["created_by_task_id"]
            isOneToOne: false
            referencedRelation: "operator_task"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_post_draft_published_post_id_fkey"
            columns: ["published_post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_post_draft_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_post_draft_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_provider: {
        Row: {
          base_url: string
          capabilities: NonNullable<Json>
          enabled: boolean
          health: string
          is_default: boolean
          label: string
          last_error_at: string | null
          last_error_code: string | null
          last_error_detail: string | null
          last_ok_at: string | null
          model_id: string
          notes: string | null
          priority: number
          provider: string
          provider_type: string
          rpm_limit: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_url: string
          capabilities?: NonNullable<Json>
          enabled?: boolean
          health?: string
          is_default?: boolean
          label: string
          last_error_at?: string | null
          last_error_code?: string | null
          last_error_detail?: string | null
          last_ok_at?: string | null
          model_id: string
          notes?: string | null
          priority?: number
          provider: string
          provider_type?: string
          rpm_limit?: number | null
          updated_at?: string
        }
        Update: {
          base_url?: string
          capabilities?: NonNullable<Json>
          enabled?: boolean
          health?: string
          is_default?: boolean
          label?: string
          last_error_at?: string | null
          last_error_code?: string | null
          last_error_detail?: string | null
          last_ok_at?: string | null
          model_id?: string
          notes?: string | null
          priority?: number
          provider?: string
          provider_type?: string
          rpm_limit?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      operator_provider_usage: {
        Row: {
          cost_is_estimate: boolean
          created_at: string
          error_code: string | null
          estimated_cost_usd: number | null
          fallback_from_model: string | null
          fallback_from_provider: string | null
          http_status: number | null
          id: number
          input_tokens: number | null
          latency_ms: number | null
          model: string
          outcome: string
          output_tokens: number | null
          provider: string
          provider_request_id: string | null
          requested_model: string | null
          served_model: string | null
          substituted: boolean
          substitution_reason: string | null
          task_id: string | null
          total_tokens: number | null
        }
        ComputedFields: never
        Insert: {
          cost_is_estimate?: boolean
          created_at?: string
          error_code?: string | null
          estimated_cost_usd?: number | null
          fallback_from_model?: string | null
          fallback_from_provider?: string | null
          http_status?: number | null
          id?: number
          input_tokens?: number | null
          latency_ms?: number | null
          model: string
          outcome: string
          output_tokens?: number | null
          provider: string
          provider_request_id?: string | null
          requested_model?: string | null
          served_model?: string | null
          substituted?: boolean
          substitution_reason?: string | null
          task_id?: string | null
          total_tokens?: number | null
        }
        Update: {
          cost_is_estimate?: boolean
          created_at?: string
          error_code?: string | null
          estimated_cost_usd?: number | null
          fallback_from_model?: string | null
          fallback_from_provider?: string | null
          http_status?: number | null
          id?: number
          input_tokens?: number | null
          latency_ms?: number | null
          model?: string
          outcome?: string
          output_tokens?: number | null
          provider?: string
          provider_request_id?: string | null
          requested_model?: string | null
          served_model?: string | null
          substituted?: boolean
          substitution_reason?: string | null
          task_id?: string | null
          total_tokens?: number | null
        }
        Relationships: []
      }
      operator_research_item: {
        Row: {
          created_at: string
          event_at: string | null
          headline: string
          id: string
          published_at: string | null
          retrieved_at: string
          source_name: string | null
          source_url: string | null
          summary: string | null
          topic: string
          uncertainty: string | null
          used_in_post_id: string | null
          verification: string
          world: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_at?: string | null
          headline: string
          id?: string
          published_at?: string | null
          retrieved_at?: string
          source_name?: string | null
          source_url?: string | null
          summary?: string | null
          topic: string
          uncertainty?: string | null
          used_in_post_id?: string | null
          verification?: string
          world?: string | null
        }
        Update: {
          created_at?: string
          event_at?: string | null
          headline?: string
          id?: string
          published_at?: string | null
          retrieved_at?: string
          source_name?: string | null
          source_url?: string | null
          summary?: string | null
          topic?: string
          uncertainty?: string | null
          used_in_post_id?: string | null
          verification?: string
          world?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "operator_research_item_used_in_post_id_fkey"
            columns: ["used_in_post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_schedule: {
        Row: {
          created_at: string
          created_by: string | null
          cron: string | null
          cron_hint: string | null
          description: string | null
          enabled: boolean
          id: string
          interval_seconds: number | null
          label: string | null
          last_run_at: string | null
          last_status: string | null
          last_task_id: string | null
          max_runs: number | null
          name: string
          next_run_at: string
          paused_reason: string | null
          payload: NonNullable<Json>
          run_count: number
          schedule_kind: string
          task_type: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          cron?: string | null
          cron_hint?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          interval_seconds?: number | null
          label?: string | null
          last_run_at?: string | null
          last_status?: string | null
          last_task_id?: string | null
          max_runs?: number | null
          name: string
          next_run_at?: string
          paused_reason?: string | null
          payload?: NonNullable<Json>
          run_count?: number
          schedule_kind?: string
          task_type: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          cron?: string | null
          cron_hint?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          interval_seconds?: number | null
          label?: string | null
          last_run_at?: string | null
          last_status?: string | null
          last_task_id?: string | null
          max_runs?: number | null
          name?: string
          next_run_at?: string
          paused_reason?: string | null
          payload?: NonNullable<Json>
          run_count?: number
          schedule_kind?: string
          task_type?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_schedule_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_staff: {
        Row: {
          active: boolean
          capabilities: string[]
          created_at: string
          display_name: string
          id: string
          is_ai: boolean
          profile_id: string
          staff_code: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          capabilities?: string[]
          created_at?: string
          display_name: string
          id?: string
          is_ai?: boolean
          profile_id: string
          staff_code: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          capabilities?: string[]
          created_at?: string
          display_name?: string
          id?: string
          is_ai?: boolean
          profile_id?: string
          staff_code?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "operator_staff_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_task: {
        Row: {
          attempt_count: number
          available_at: string
          cancelled_at: string | null
          cancelled_by: string | null
          conversation_id: string | null
          created_at: string
          destination_id: string | null
          destination_type: string | null
          error_code: string | null
          error_detail: string | null
          fallback_used: boolean
          finished_at: string | null
          id: string
          idempotency_key: string | null
          input: NonNullable<Json>
          lease_expires_at: string | null
          lease_owner: string | null
          max_attempts: number
          model: string | null
          model_substituted: boolean
          priority: number
          provider: string | null
          requested_model: string | null
          requested_provider: string | null
          requester_profile_id: string | null
          result: Json | null
          served_model: string | null
          served_provider: string | null
          source_event_id: string | null
          started_at: string | null
          status: string
          substitution_reason: string | null
          task_type: string
          updated_at: string
          verification_summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          available_at?: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          conversation_id?: string | null
          created_at?: string
          destination_id?: string | null
          destination_type?: string | null
          error_code?: string | null
          error_detail?: string | null
          fallback_used?: boolean
          finished_at?: string | null
          id?: string
          idempotency_key?: string | null
          input?: NonNullable<Json>
          lease_expires_at?: string | null
          lease_owner?: string | null
          max_attempts?: number
          model?: string | null
          model_substituted?: boolean
          priority?: number
          provider?: string | null
          requested_model?: string | null
          requested_provider?: string | null
          requester_profile_id?: string | null
          result?: Json | null
          served_model?: string | null
          served_provider?: string | null
          source_event_id?: string | null
          started_at?: string | null
          status?: string
          substitution_reason?: string | null
          task_type: string
          updated_at?: string
          verification_summary?: NonNullable<Json>
        }
        Update: {
          attempt_count?: number
          available_at?: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          conversation_id?: string | null
          created_at?: string
          destination_id?: string | null
          destination_type?: string | null
          error_code?: string | null
          error_detail?: string | null
          fallback_used?: boolean
          finished_at?: string | null
          id?: string
          idempotency_key?: string | null
          input?: NonNullable<Json>
          lease_expires_at?: string | null
          lease_owner?: string | null
          max_attempts?: number
          model?: string | null
          model_substituted?: boolean
          priority?: number
          provider?: string | null
          requested_model?: string | null
          requested_provider?: string | null
          requester_profile_id?: string | null
          result?: Json | null
          served_model?: string | null
          served_provider?: string | null
          source_event_id?: string | null
          started_at?: string | null
          status?: string
          substitution_reason?: string | null
          task_type?: string
          updated_at?: string
          verification_summary?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "operator_task_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_task_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "operator_conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_task_requester_profile_id_fkey"
            columns: ["requester_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_tool: {
        Row: {
          approval_required: boolean
          description: string
          enabled: boolean
          family: string
          input_schema: NonNullable<Json>
          name: string
          output_schema: Json | null
          permission: string
          rate_limit_per_min: number | null
          read_only: boolean
          timeout_ms: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_required?: boolean
          description: string
          enabled?: boolean
          family: string
          input_schema: NonNullable<Json>
          name: string
          output_schema?: Json | null
          permission: string
          rate_limit_per_min?: number | null
          read_only?: boolean
          timeout_ms?: number
          updated_at?: string
        }
        Update: {
          approval_required?: boolean
          description?: string
          enabled?: boolean
          family?: string
          input_schema?: NonNullable<Json>
          name?: string
          output_schema?: Json | null
          permission?: string
          rate_limit_per_min?: number | null
          read_only?: boolean
          timeout_ms?: number
          updated_at?: string
        }
        Relationships: []
      }
      operator_tool_call: {
        Row: {
          args: NonNullable<Json>
          created_at: string
          duration_ms: number | null
          error_code: string | null
          error_detail: string | null
          id: string
          outcome: string
          result: Json | null
          task_id: string | null
          tool: string
        }
        ComputedFields: never
        Insert: {
          args?: NonNullable<Json>
          created_at?: string
          duration_ms?: number | null
          error_code?: string | null
          error_detail?: string | null
          id?: string
          outcome: string
          result?: Json | null
          task_id?: string | null
          tool: string
        }
        Update: {
          args?: NonNullable<Json>
          created_at?: string
          duration_ms?: number | null
          error_code?: string | null
          error_detail?: string | null
          id?: string
          outcome?: string
          result?: Json | null
          task_id?: string | null
          tool?: string
        }
        Relationships: []
      }
      operator_voice_request: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          error_code: string | null
          id: string
          model: string
          outcome: string
          usage: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          error_code?: string | null
          id?: string
          model: string
          outcome?: string
          usage?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          error_code?: string | null
          id?: string
          model?: string
          outcome?: string
          usage?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "operator_voice_request_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_voice_turn: {
        Row: {
          actor_id: string | null
          audio_storage_path: string | null
          conversation_id: string | null
          created_at: string
          error_detail: string | null
          id: string
          input_duration_ms: number | null
          latency_ms: number | null
          mode: string
          reasoning_model: string | null
          reasoning_provider: string | null
          reply_audio_storage_path: string | null
          spoken_summary: string | null
          status: string
          stt_model: string | null
          task_id: string | null
          transcript: string | null
          tts_model: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          audio_storage_path?: string | null
          conversation_id?: string | null
          created_at?: string
          error_detail?: string | null
          id?: string
          input_duration_ms?: number | null
          latency_ms?: number | null
          mode?: string
          reasoning_model?: string | null
          reasoning_provider?: string | null
          reply_audio_storage_path?: string | null
          spoken_summary?: string | null
          status?: string
          stt_model?: string | null
          task_id?: string | null
          transcript?: string | null
          tts_model?: string | null
        }
        Update: {
          actor_id?: string | null
          audio_storage_path?: string | null
          conversation_id?: string | null
          created_at?: string
          error_detail?: string | null
          id?: string
          input_duration_ms?: number | null
          latency_ms?: number | null
          mode?: string
          reasoning_model?: string | null
          reasoning_provider?: string | null
          reply_audio_storage_path?: string | null
          spoken_summary?: string | null
          status?: string
          stt_model?: string | null
          task_id?: string | null
          transcript?: string | null
          tts_model?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "operator_voice_turn_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_voice_turn_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "operator_conversation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_voice_turn_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "operator_task"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_worker_health: {
        Row: {
          last_error: string | null
          last_seen_at: string
          meta: NonNullable<Json>
          tasks_processed: number
          version: string | null
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          last_error?: string | null
          last_seen_at?: string
          meta?: NonNullable<Json>
          tasks_processed?: number
          version?: string | null
          worker_id: string
        }
        Update: {
          last_error?: string | null
          last_seen_at?: string
          meta?: NonNullable<Json>
          tasks_processed?: number
          version?: string | null
          worker_id?: string
        }
        Relationships: []
      }
      people: {
        Row: {
          bio: string | null
          birth_date: string | null
          catalog_synced_at: string | null
          content_hash: string | null
          created_at: string
          external_id: string
          follower_count: number
          id: string
          known_for_count: number
          korean_name: string | null
          name: string
          photo_url: string | null
          popularity: number | null
          provider_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          birth_date?: string | null
          catalog_synced_at?: string | null
          content_hash?: string | null
          created_at?: string
          external_id: string
          follower_count?: number
          id?: string
          known_for_count?: number
          korean_name?: string | null
          name: string
          photo_url?: string | null
          popularity?: number | null
          provider_id: string
          updated_at?: string
        }
        Update: {
          bio?: string | null
          birth_date?: string | null
          catalog_synced_at?: string | null
          content_hash?: string | null
          created_at?: string
          external_id?: string
          follower_count?: number
          id?: string
          known_for_count?: number
          korean_name?: string | null
          name?: string
          photo_url?: string | null
          popularity?: number | null
          provider_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "people_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
        ]
      }
      person_follows: {
        Row: {
          created_at: string
          person_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          person_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          person_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_follows_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_follows_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_media: {
        Row: {
          created_at: string
          duration_ms: number | null
          height: number | null
          id: string
          kind: string
          position: number
          post_id: string
          poster_path: string | null
          storage_path: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number | null
          height?: number | null
          id?: string
          kind: string
          position?: number
          post_id: string
          poster_path?: string | null
          storage_path: string
          width?: number | null
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          height?: number | null
          id?: string
          kind?: string
          position?: number
          post_id?: string
          poster_path?: string | null
          storage_path?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "post_media_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_poll_votes: {
        Row: {
          created_at: string
          option_index: number
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          option_index: number
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          option_index?: number
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_poll_votes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "post_polls"
            referencedColumns: ["post_id"]
          },
          {
            foreignKeyName: "post_poll_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_polls: {
        Row: {
          closes_at: string | null
          created_at: string
          options: string[]
          post_id: string
          question: string
        }
        ComputedFields: never
        Insert: {
          closes_at?: string | null
          created_at?: string
          options: string[]
          post_id: string
          question: string
        }
        Update: {
          closes_at?: string | null
          created_at?: string
          options?: string[]
          post_id?: string
          question?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_polls_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: true
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_shares: {
        Row: {
          channel: Database["public"]["Enums"]["share_channel"]
          created_at: string
          id: string
          post_id: string
          share_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: Database["public"]["Enums"]["share_channel"]
          created_at?: string
          id?: string
          post_id: string
          share_date?: string
          user_id: string
        }
        Update: {
          channel?: Database["public"]["Enums"]["share_channel"]
          created_at?: string
          id?: string
          post_id?: string
          share_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_shares_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_shares_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          author_id: string
          body: string
          comment_count: number
          community_id: string | null
          created_at: string
          cried_count: number
          deleted_at: string | null
          edited_at: string | null
          episode: number | null
          furious_count: number
          hashtags: string[]
          hidden_at: string | null
          id: string
          kind: Database["public"]["Enums"]["discussion_kind"] | null
          laughed_count: number
          loved_count: number
          mentions: string[]
          rating: number | null
          save_count: number
          screamed_count: number
          search_document: unknown
          season: number | null
          secondary_title_id: string | null
          share_count: number
          spoiler: Database["public"]["Enums"]["spoiler_level"]
          state: Database["public"]["Enums"]["content_state"]
          swooned_count: number
          title: string | null
          title_id: string | null
          type: Database["public"]["Enums"]["post_type"]
          updated_at: string
          verdict: string | null
          visibility: Database["public"]["Enums"]["visibility"]
          world: string | null
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          comment_count?: number
          community_id?: string | null
          created_at?: string
          cried_count?: number
          deleted_at?: string | null
          edited_at?: string | null
          episode?: number | null
          furious_count?: number
          hashtags?: string[]
          hidden_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["discussion_kind"] | null
          laughed_count?: number
          loved_count?: number
          mentions?: string[]
          rating?: number | null
          save_count?: number
          screamed_count?: number
          search_document?: never
          season?: number | null
          secondary_title_id?: string | null
          share_count?: number
          spoiler?: Database["public"]["Enums"]["spoiler_level"]
          state?: Database["public"]["Enums"]["content_state"]
          swooned_count?: number
          title?: string | null
          title_id?: string | null
          type?: Database["public"]["Enums"]["post_type"]
          updated_at?: string
          verdict?: string | null
          visibility?: Database["public"]["Enums"]["visibility"]
          world?: string | null
        }
        Update: {
          author_id?: string
          body?: string
          comment_count?: number
          community_id?: string | null
          created_at?: string
          cried_count?: number
          deleted_at?: string | null
          edited_at?: string | null
          episode?: number | null
          furious_count?: number
          hashtags?: string[]
          hidden_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["discussion_kind"] | null
          laughed_count?: number
          loved_count?: number
          mentions?: string[]
          rating?: number | null
          save_count?: number
          screamed_count?: number
          search_document?: never
          season?: number | null
          secondary_title_id?: string | null
          share_count?: number
          spoiler?: Database["public"]["Enums"]["spoiler_level"]
          state?: Database["public"]["Enums"]["content_state"]
          swooned_count?: number
          title?: string | null
          title_id?: string | null
          type?: Database["public"]["Enums"]["post_type"]
          updated_at?: string
          verdict?: string | null
          visibility?: Database["public"]["Enums"]["visibility"]
          world?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_secondary_title_id_fkey"
            columns: ["secondary_title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_world_fkey"
            columns: ["world"]
            isOneToOne: false
            referencedRelation: "worlds"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_status: Database["public"]["Enums"]["account_status"]
          auth_sub: string | null
          avatar_path: string | null
          banner_url: string | null
          bio: string | null
          comment_count: number
          created_at: string
          deleted_at: string | null
          display_name: string
          exclude_from_competitions: boolean
          favorite_genres: string[]
          favorite_title_ids: string[]
          featured_badge_ids: string[]
          follower_count: number
          following_count: number
          handle: string
          id: string
          is_ai: boolean
          is_banned: boolean
          is_founder: boolean
          is_private: boolean
          onboarding_completed: boolean
          onboarding_genres: string[]
          onboarding_intent: string | null
          onboarding_step: number
          post_count: number
          role: Database["public"]["Enums"]["profile_role"]
          suspended_until: string | null
          updated_at: string
          verification_note: string | null
          verification_tier: string
          verified: boolean
          verified_at: string | null
          verified_by: string | null
          worlds: string[]
        }
        ComputedFields: never
        Insert: {
          account_status?: Database["public"]["Enums"]["account_status"]
          auth_sub?: string | null
          avatar_path?: string | null
          banner_url?: string | null
          bio?: string | null
          comment_count?: number
          created_at?: string
          deleted_at?: string | null
          display_name: string
          exclude_from_competitions?: boolean
          favorite_genres?: string[]
          favorite_title_ids?: string[]
          featured_badge_ids?: string[]
          follower_count?: number
          following_count?: number
          handle: string
          id: string
          is_ai?: boolean
          is_banned?: boolean
          is_founder?: boolean
          is_private?: boolean
          onboarding_completed?: boolean
          onboarding_genres?: string[]
          onboarding_intent?: string | null
          onboarding_step?: number
          post_count?: number
          role?: Database["public"]["Enums"]["profile_role"]
          suspended_until?: string | null
          updated_at?: string
          verification_note?: string | null
          verification_tier?: string
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
          worlds?: string[]
        }
        Update: {
          account_status?: Database["public"]["Enums"]["account_status"]
          auth_sub?: string | null
          avatar_path?: string | null
          banner_url?: string | null
          bio?: string | null
          comment_count?: number
          created_at?: string
          deleted_at?: string | null
          display_name?: string
          exclude_from_competitions?: boolean
          favorite_genres?: string[]
          favorite_title_ids?: string[]
          featured_badge_ids?: string[]
          follower_count?: number
          following_count?: number
          handle?: string
          id?: string
          is_ai?: boolean
          is_banned?: boolean
          is_founder?: boolean
          is_private?: boolean
          onboarding_completed?: boolean
          onboarding_genres?: string[]
          onboarding_intent?: string | null
          onboarding_step?: number
          post_count?: number
          role?: Database["public"]["Enums"]["profile_role"]
          suspended_until?: string | null
          updated_at?: string
          verification_note?: string | null
          verification_tier?: string
          verified?: boolean
          verified_at?: string | null
          verified_by?: string | null
          worlds?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "profiles_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      providers: {
        Row: {
          base_url: string | null
          created_at: string
          id: string
          is_active: boolean
          label: string
        }
        ComputedFields: never
        Insert: {
          base_url?: string | null
          created_at?: string
          id: string
          is_active?: boolean
          label: string
        }
        Update: {
          base_url?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          app_version: string | null
          created_at: string
          device_name: string | null
          disabled_at: string | null
          id: string
          last_seen_at: string
          locale: string | null
          platform: Database["public"]["Enums"]["push_platform"]
          time_zone: string | null
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          created_at?: string
          device_name?: string | null
          disabled_at?: string | null
          id?: string
          last_seen_at?: string
          locale?: string | null
          platform: Database["public"]["Enums"]["push_platform"]
          time_zone?: string | null
          token: string
          user_id: string
        }
        Update: {
          app_version?: string | null
          created_at?: string
          device_name?: string | null
          disabled_at?: string | null
          id?: string
          last_seen_at?: string
          locale?: string | null
          platform?: Database["public"]["Enums"]["push_platform"]
          time_zone?: string | null
          token?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reactions: {
        Row: {
          comment_id: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["reaction_kind"]
          post_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["reaction_kind"]
          post_id?: string | null
          user_id: string
        }
        Update: {
          comment_id?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["reaction_kind"]
          post_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reactions_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reactions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_logs: {
        Row: {
          book_id: string
          client_key: string | null
          created_at: string
          id: string
          pages: number
          read_on: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          client_key?: string | null
          created_at?: string
          id?: string
          pages: number
          read_on: string
          user_id: string
        }
        Update: {
          book_id?: string
          client_key?: string | null
          created_at?: string
          id?: string
          pages?: number
          read_on?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_logs_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "book_titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recognition_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          badge_id: string | null
          created_at: string
          domain: string
          id: string
          new_state: NonNullable<Json>
          previous_state: NonNullable<Json>
          reason: string
          serial_number: number | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          badge_id?: string | null
          created_at?: string
          domain: string
          id?: string
          new_state?: NonNullable<Json>
          previous_state?: NonNullable<Json>
          reason: string
          serial_number?: number | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          badge_id?: string | null
          created_at?: string
          domain?: string
          id?: string
          new_state?: NonNullable<Json>
          previous_state?: NonNullable<Json>
          reason?: string
          serial_number?: number | null
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recognition_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recognition_audit_log_badge_id_fkey"
            columns: ["badge_id"]
            isOneToOne: false
            referencedRelation: "badge_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recognition_audit_log_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recognition_config: {
        Row: {
          awards_enabled: boolean
          day_one_window_hours: number
          founding_member_cap: number
          founding_member_window_days: number
          founding_ten_cap: number
          id: number
          launch_starts_at: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          awards_enabled?: boolean
          day_one_window_hours?: number
          founding_member_cap?: number
          founding_member_window_days?: number
          founding_ten_cap?: number
          id?: number
          launch_starts_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          awards_enabled?: boolean
          day_one_window_hours?: number
          founding_member_cap?: number
          founding_member_window_days?: number
          founding_ten_cap?: number
          id?: number
          launch_starts_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recognition_config_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          created_at: string
          detail: string | null
          id: string
          reason: string
          reporter_id: string
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: Database["public"]["Enums"]["report_status"]
          target_id: string
          target_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: string | null
          id?: string
          reason: string
          reporter_id: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          target_id: string
          target_type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          detail?: string | null
          id?: string
          reason?: string
          reporter_id?: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          target_id?: string
          target_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      saves: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saves_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saves_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      seasonal_config: {
        Row: {
          admin_preview: boolean
          enabled: boolean
          ends_at: string
          label: string
          payload: NonNullable<Json>
          starts_at: string
          theme_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_preview?: boolean
          enabled?: boolean
          ends_at: string
          label: string
          payload?: NonNullable<Json>
          starts_at: string
          theme_key: string
          updated_at?: string
        }
        Update: {
          admin_preview?: boolean
          enabled?: boolean
          ends_at?: string
          label?: string
          payload?: NonNullable<Json>
          starts_at?: string
          theme_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      shelf_items: {
        Row: {
          added_at: string
          book_id: string
          current_page: number
          finished_on: string | null
          note: string | null
          rating: number | null
          shelf: string
          started_on: string | null
          total_pages_override: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          book_id: string
          current_page?: number
          finished_on?: string | null
          note?: string | null
          rating?: number | null
          shelf?: string
          started_on?: string | null
          total_pages_override?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          added_at?: string
          book_id?: string
          current_page?: number
          finished_on?: string | null
          note?: string | null
          rating?: number | null
          shelf?: string
          started_on?: string | null
          total_pages_override?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shelf_items_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "book_titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shelf_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          app_version: string | null
          category: string
          created_at: string
          description: string
          diagnostics: NonNullable<Json>
          id: string
          platform: string | null
          reporter_email: string | null
          reporter_id: string | null
          route_name: string | null
          screenshot_url: string | null
          staff_note: string | null
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          category?: string
          created_at?: string
          description: string
          diagnostics?: NonNullable<Json>
          id?: string
          platform?: string | null
          reporter_email?: string | null
          reporter_id?: string | null
          route_name?: string | null
          screenshot_url?: string | null
          staff_note?: string | null
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          app_version?: string | null
          category?: string
          created_at?: string
          description?: string
          diagnostics?: NonNullable<Json>
          id?: string
          platform?: string | null
          reporter_email?: string | null
          reporter_id?: string | null
          route_name?: string | null
          screenshot_url?: string | null
          staff_note?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      title_alerts: {
        Row: {
          created_at: string
          title_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          title_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          title_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "title_alerts_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "title_alerts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      title_episodes: {
        Row: {
          air_date: string | null
          air_time: string | null
          catalog_synced_at: string | null
          created_at: string
          episode_type: number
          number: number
          runtime_minutes: number | null
          season: number
          still_url: string | null
          synopsis: string | null
          title: string | null
          title_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          air_date?: string | null
          air_time?: string | null
          catalog_synced_at?: string | null
          created_at?: string
          episode_type?: number
          number: number
          runtime_minutes?: number | null
          season: number
          still_url?: string | null
          synopsis?: string | null
          title?: string | null
          title_id: string
          updated_at?: string
        }
        Update: {
          air_date?: string | null
          air_time?: string | null
          catalog_synced_at?: string | null
          created_at?: string
          episode_type?: number
          number?: number
          runtime_minutes?: number | null
          season?: number
          still_url?: string | null
          synopsis?: string | null
          title?: string | null
          title_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "title_episodes_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
        ]
      }
      title_follows: {
        Row: {
          created_at: string
          title_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          title_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          title_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "title_follows_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "title_follows_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      title_people: {
        Row: {
          catalog_synced_at: string | null
          character: string | null
          job: string
          order_index: number
          person_id: string
          title_id: string
        }
        ComputedFields: never
        Insert: {
          catalog_synced_at?: string | null
          character?: string | null
          job?: string
          order_index?: number
          person_id: string
          title_id: string
        }
        Update: {
          catalog_synced_at?: string | null
          character?: string | null
          job?: string
          order_index?: number
          person_id?: string
          title_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "title_people_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "title_people_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
        ]
      }
      title_ratings: {
        Row: {
          created_at: string
          score: number
          title_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          score: number
          title_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          score?: number
          title_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "title_ratings_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "title_ratings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      titles: {
        Row: {
          airs_on: string | null
          backdrop_url: string | null
          catalog_missing_count: number
          catalog_synced_at: string | null
          catalog_unavailable_at: string | null
          community_rating: number | null
          content_hash: string | null
          created_at: string
          end_year: number | null
          episode_count: number
          external_id: string
          first_air_date: string | null
          follower_count: number
          genres: string[]
          id: string
          last_air_date: string | null
          media_type: Database["public"]["Enums"]["media_type"]
          network: string | null
          next_episode_at: string | null
          origin_country: string[]
          original_language: string | null
          original_title: string | null
          popularity: number | null
          poster_url: string | null
          provider_data: NonNullable<Json>
          provider_id: string
          runtime_minutes: number | null
          search_document: unknown
          season_count: number
          status: Database["public"]["Enums"]["title_status"]
          streaming_on: string[]
          synopsis: string | null
          tags: string[]
          title: string
          tone: string | null
          trailer_url: string | null
          updated_at: string
          vote_average: number | null
          vote_count: number
          world: string
          year: number
          catalog_lifecycle_of:
            | Database["public"]["Enums"]["catalog_lifecycle"]
            | null
          is_non_scripted_noise: boolean | null
        }
        ComputedFields: "catalog_lifecycle_of" | "is_non_scripted_noise"
        Insert: {
          airs_on?: string | null
          backdrop_url?: string | null
          catalog_missing_count?: number
          catalog_synced_at?: string | null
          catalog_unavailable_at?: string | null
          community_rating?: number | null
          content_hash?: string | null
          created_at?: string
          end_year?: number | null
          episode_count?: number
          external_id: string
          first_air_date?: string | null
          follower_count?: number
          genres?: string[]
          id?: string
          last_air_date?: string | null
          media_type: Database["public"]["Enums"]["media_type"]
          network?: string | null
          next_episode_at?: string | null
          origin_country?: string[]
          original_language?: string | null
          original_title?: string | null
          popularity?: number | null
          poster_url?: string | null
          provider_data?: NonNullable<Json>
          provider_id: string
          runtime_minutes?: number | null
          search_document?: never
          season_count?: number
          status?: Database["public"]["Enums"]["title_status"]
          streaming_on?: string[]
          synopsis?: string | null
          tags?: string[]
          title: string
          tone?: string | null
          trailer_url?: string | null
          updated_at?: string
          vote_average?: number | null
          vote_count?: number
          world: string
          year: number
        }
        Update: {
          airs_on?: string | null
          backdrop_url?: string | null
          catalog_missing_count?: number
          catalog_synced_at?: string | null
          catalog_unavailable_at?: string | null
          community_rating?: number | null
          content_hash?: string | null
          created_at?: string
          end_year?: number | null
          episode_count?: number
          external_id?: string
          first_air_date?: string | null
          follower_count?: number
          genres?: string[]
          id?: string
          last_air_date?: string | null
          media_type?: Database["public"]["Enums"]["media_type"]
          network?: string | null
          next_episode_at?: string | null
          origin_country?: string[]
          original_language?: string | null
          original_title?: string | null
          popularity?: number | null
          poster_url?: string | null
          provider_data?: NonNullable<Json>
          provider_id?: string
          runtime_minutes?: number | null
          search_document?: never
          season_count?: number
          status?: Database["public"]["Enums"]["title_status"]
          streaming_on?: string[]
          synopsis?: string | null
          tags?: string[]
          title?: string
          tone?: string | null
          trailer_url?: string | null
          updated_at?: string
          vote_average?: number | null
          vote_count?: number
          world?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "titles_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "titles_world_fkey"
            columns: ["world"]
            isOneToOne: false
            referencedRelation: "worlds"
            referencedColumns: ["id"]
          },
        ]
      }
      track_entries: {
        Row: {
          client_key: string | null
          created_at: string
          episode: number | null
          id: string
          is_rewatch: boolean
          note: string | null
          rating: number | null
          season: number | null
          source: string
          title_id: string
          unit: string
          user_id: string
          visibility: string
          watched_at: string
          watched_on: string
        }
        ComputedFields: never
        Insert: {
          client_key?: string | null
          created_at?: string
          episode?: number | null
          id?: string
          is_rewatch?: boolean
          note?: string | null
          rating?: number | null
          season?: number | null
          source?: string
          title_id: string
          unit?: string
          user_id: string
          visibility?: string
          watched_at?: string
          watched_on: string
        }
        Update: {
          client_key?: string | null
          created_at?: string
          episode?: number | null
          id?: string
          is_rewatch?: boolean
          note?: string | null
          rating?: number | null
          season?: number | null
          source?: string
          title_id?: string
          unit?: string
          user_id?: string
          visibility?: string
          watched_at?: string
          watched_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "track_entries_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "track_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_awards: {
        Row: {
          award_note: string | null
          awarded_at: string
          awarded_by: string | null
          badge_id: string
          id: string
          metadata: NonNullable<Json>
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          serial_number: number | null
          source: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          award_note?: string | null
          awarded_at?: string
          awarded_by?: string | null
          badge_id: string
          id?: string
          metadata?: NonNullable<Json>
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          serial_number?: number | null
          source?: string
          status?: string
          user_id: string
        }
        Update: {
          award_note?: string | null
          awarded_at?: string
          awarded_by?: string | null
          badge_id?: string
          id?: string
          metadata?: NonNullable<Json>
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          serial_number?: number | null
          source?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_awards_awarded_by_fkey"
            columns: ["awarded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_awards_badge_id_fkey"
            columns: ["badge_id"]
            isOneToOne: false
            referencedRelation: "badge_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_awards_revoked_by_fkey"
            columns: ["revoked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_awards_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          autoplay: Database["public"]["Enums"]["autoplay_mode"]
          created_at: string
          data_saver: boolean
          guidelines_accepted: boolean
          guidelines_accepted_at: string | null
          language: string
          muted_words: string[]
          notify_episodes: boolean
          notify_highlights: boolean
          notify_social: boolean
          notify_system: boolean
          one_tap_reactions: boolean
          personalization: boolean
          protection: Database["public"]["Enums"]["protection_level"]
          quiet_hours: boolean
          reduce_motion: boolean
          terms_version: number
          true_black: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          autoplay?: Database["public"]["Enums"]["autoplay_mode"]
          created_at?: string
          data_saver?: boolean
          guidelines_accepted?: boolean
          guidelines_accepted_at?: string | null
          language?: string
          muted_words?: string[]
          notify_episodes?: boolean
          notify_highlights?: boolean
          notify_social?: boolean
          notify_system?: boolean
          one_tap_reactions?: boolean
          personalization?: boolean
          protection?: Database["public"]["Enums"]["protection_level"]
          quiet_hours?: boolean
          reduce_motion?: boolean
          terms_version?: number
          true_black?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          autoplay?: Database["public"]["Enums"]["autoplay_mode"]
          created_at?: string
          data_saver?: boolean
          guidelines_accepted?: boolean
          guidelines_accepted_at?: string | null
          language?: string
          muted_words?: string[]
          notify_episodes?: boolean
          notify_highlights?: boolean
          notify_social?: boolean
          notify_system?: boolean
          one_tap_reactions?: boolean
          personalization?: boolean
          protection?: Database["public"]["Enums"]["protection_level"]
          quiet_hours?: boolean
          reduce_motion?: boolean
          terms_version?: number
          true_black?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      verification_requests: {
        Row: {
          category: string
          created_at: string
          evidence_links: string[]
          id: string
          requested_tier: string
          review_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          statement: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          evidence_links?: string[]
          id?: string
          requested_tier?: string
          review_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          statement: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          evidence_links?: string[]
          id?: string
          requested_tier?: string
          review_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          statement?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "verification_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verification_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      video_access_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          note: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          note?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_access_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_access_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      video_creators: {
        Row: {
          created_at: string
          granted_at: string
          granted_by: string | null
          monthly_byte_budget: number
          note: string | null
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_at?: string
          granted_by?: string | null
          monthly_byte_budget?: number
          note?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          granted_at?: string
          granted_by?: string | null
          monthly_byte_budget?: number
          note?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_creators_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_creators_revoked_by_fkey"
            columns: ["revoked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_creators_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      watchlist_items: {
        Row: {
          added_at: string
          completed_at: string | null
          current_episode: number
          note: string | null
          season: number
          status: Database["public"]["Enums"]["watch_status"]
          title_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          completed_at?: string | null
          current_episode?: number
          note?: string | null
          season?: number
          status?: Database["public"]["Enums"]["watch_status"]
          title_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          added_at?: string
          completed_at?: string | null
          current_episode?: number
          note?: string | null
          season?: number
          status?: Database["public"]["Enums"]["watch_status"]
          title_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "watchlist_items_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "titles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlist_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      worlds: {
        Row: {
          created_at: string
          flag: string
          id: string
          label: string
          short_label: string
          sort_order: number
          tint: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          flag: string
          id: string
          label: string
          short_label: string
          sort_order?: number
          tint: string
        }
        Update: {
          created_at?: string
          flag?: string
          id?: string
          label?: string
          short_label?: string
          sort_order?: number
          tint?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_dashboard_metrics: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_grant_badge: {
        Args: {
          p_badge_id: string
          p_reason: string
          p_serial_number?: number
          p_target_user_id: string
        }
        Returns: Json
      }
      admin_list_audit_log: {
        Args: { p_domain?: string; p_limit?: number }
        Returns: Json
      }
      admin_list_verification_requests: {
        Args: { p_limit?: number; p_status?: string }
        Returns: Json
      }
      admin_manage_user_account: {
        Args: {
          p_account_status?: string
          p_exclude_from_competitions?: boolean
          p_reason?: string
          p_role?: string
          p_target_user_id: string
        }
        Returns: Json
      }
      admin_review_verification_request: {
        Args: {
          p_decision: string
          p_reason: string
          p_request_id: string
          p_tier: string
        }
        Returns: Json
      }
      admin_revoke_badge: {
        Args: { p_award_id: string; p_reason: string; p_release_slot?: boolean }
        Returns: Json
      }
      admin_search_users: {
        Args: {
          p_filter?: string
          p_limit?: number
          p_offset?: number
          p_query?: string
        }
        Returns: Json
      }
      admin_set_verification: {
        Args: { p_reason: string; p_target_user_id: string; p_tier: string }
        Returns: Json
      }
      admin_tracker_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_update_recognition_config: {
        Args: {
          p_awards_enabled: boolean
          p_day_one_window_hours: number
          p_founding_member_cap: number
          p_founding_member_window_days: number
          p_launch_starts_at: string
          p_reason: string
        }
        Returns: Json
      }
      admin_upsert_badge_definition: {
        Args: {
          p_accent_hex: string
          p_category: string
          p_description: string
          p_icon_key: string
          p_id: string
          p_is_active?: boolean
          p_is_automatic?: boolean
          p_is_numbered?: boolean
          p_max_supply?: number
          p_name: string
          p_rarity: string
          p_sort_order?: number
          p_subtitle: string
        }
        Returns: Json
      }
      airing_titles: {
        Args: { p_limit?: number; p_offset?: number; p_world?: string }
        Returns: {
          airs_on: string
          backdrop_url: string
          episode_count: number
          episodes_this_week: number
          follower_count: number
          genres: string[]
          id: string
          media_type: Database["public"]["Enums"]["media_type"]
          network: string
          next_episode_at: string
          poster_url: string
          season_count: number
          synopsis: string
          title: string
          world: string
          year: number
        }[]
      }
      announce_app_release: {
        Args: {
          p_release_notes?: string
          p_version_code: number
          p_version_name: string
        }
        Returns: Json
      }
      author_has_live_post: { Args: { p_profile_id: string }; Returns: boolean }
      ban_community_member: {
        Args: { p_community_id: string; p_reason?: string; p_user_id: string }
        Returns: Database["public"]["Enums"]["membership_status"]
      }
      begin_media_upload: {
        Args: {
          p_byte_size?: number
          p_content_type?: string
          p_kind?: string
          p_storage_path: string
        }
        Returns: string
      }
      browse_titles: {
        Args: {
          p_genre?: string
          p_limit?: number
          p_offset?: number
          p_provider?: string
          p_sort?: string
          p_world?: string
        }
        Returns: {
          airs_on: string | null
          backdrop_url: string | null
          catalog_missing_count: number
          catalog_synced_at: string | null
          catalog_unavailable_at: string | null
          community_rating: number | null
          content_hash: string | null
          created_at: string
          end_year: number | null
          episode_count: number
          external_id: string
          first_air_date: string | null
          follower_count: number
          genres: string[]
          id: string
          last_air_date: string | null
          media_type: Database["public"]["Enums"]["media_type"]
          network: string | null
          next_episode_at: string | null
          origin_country: string[]
          original_language: string | null
          original_title: string | null
          popularity: number | null
          poster_url: string | null
          provider_data: NonNullable<Json>
          provider_id: string
          runtime_minutes: number | null
          search_document: unknown
          season_count: number
          status: Database["public"]["Enums"]["title_status"]
          streaming_on: string[]
          synopsis: string | null
          tags: string[]
          title: string
          tone: string | null
          trailer_url: string | null
          updated_at: string
          vote_average: number | null
          vote_count: number
          world: string
          year: number
        }[]
        SetofOptions: {
          from: "*"
          to: "titles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      bump_comment_reaction_counts: {
        Args: {
          p_comment_id: string
          p_delta: number
          p_kind: Database["public"]["Enums"]["reaction_kind"]
        }
        Returns: undefined
      }
      bump_post_reaction_counts: {
        Args: {
          p_delta: number
          p_kind: Database["public"]["Enums"]["reaction_kind"]
          p_post_id: string
        }
        Returns: undefined
      }
      can_administer_community: {
        Args: { p_community_id: string }
        Returns: boolean
      }
      can_view_author_content: {
        Args: { p_author_id: string; p_viewer?: string }
        Returns: boolean
      }
      catalog_begin_run: {
        Args: {
          p_idempotency_key?: string
          p_job: string
          p_provider_id?: string
        }
        Returns: string
      }
      catalog_finish_run: {
        Args: {
          p_error?: string
          p_items_missing?: number
          p_items_seen?: number
          p_items_unchanged?: number
          p_items_written?: number
          p_run_id: string
          p_status: string
        }
        Returns: undefined
      }
      catalog_is_valid_world: {
        Args: {
          p_genres: string[]
          p_media_type: string
          p_origin_country: string[]
          p_original_language: string
          p_world: string
        }
        Returns: boolean
      }
      catalog_lifecycle_of: {
        Args: {
          p_title: Omit<
            Database["public"]["Tables"]["titles"]["Row"],
            Database["public"]["Tables"]["titles"]["ComputedFields"]
          >
        }
        Returns: Database["public"]["Enums"]["catalog_lifecycle"]
      }
      catalog_mark_missing: {
        Args: {
          p_external_ids: string[]
          p_media_type: Database["public"]["Enums"]["media_type"]
          p_provider_id: string
        }
        Returns: number
      }
      catalog_missing_threshold: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      catalog_provider_health: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      catalog_provider_is_usable: {
        Args: { p_provider_id: string }
        Returns: boolean
      }
      catalog_recompute_next_episode: {
        Args: { p_title_id: string }
        Returns: string
      }
      catalog_recompute_title_state: {
        Args: { p_title_id: string }
        Returns: Database["public"]["Enums"]["title_status"]
      }
      catalog_refresh_interval: {
        Args: { p_status: Database["public"]["Enums"]["title_status"] }
        Returns: string
      }
      catalog_relevance_score: {
        Args: {
          p_lifecycle?: Database["public"]["Enums"]["catalog_lifecycle"]
          p_title: Omit<
            Database["public"]["Tables"]["titles"]["Row"],
            Database["public"]["Tables"]["titles"]["ComputedFields"]
          >
          p_world?: string
        }
        Returns: number
      }
      catalog_upsert_episodes: {
        Args: { p_episodes: Json; p_season: number; p_title_id: string }
        Returns: number
      }
      catalog_upsert_person: {
        Args: { p_payload: Json; p_provider_id: string }
        Returns: string
      }
      catalog_upsert_title: {
        Args: { p_payload: Json; p_provider_id: string }
        Returns: {
          id: string
          written: boolean
        }[]
      }
      catalog_upsert_title_people: {
        Args: { p_credits: Json; p_title_id: string }
        Returns: number
      }
      change_my_handle: { Args: { p_new_handle: string }; Returns: string }
      claim_community_ownership: {
        Args: { p_community_id: string }
        Returns: boolean
      }
      claim_media_removals: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          path: string
          reason: Database["public"]["Enums"]["media_removal_reason"]
        }[]
      }
      claim_moderation_reports: {
        Args: { p_limit?: number; p_stale_before?: string }
        Returns: {
          created_at: string
          detail: string | null
          id: string
          reason: string
          reporter_id: string
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: Database["public"]["Enums"]["report_status"]
          target_id: string
          target_type: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "reports"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_notification_deliveries: {
        Args: { p_limit?: number; p_max_attempts?: number }
        Returns: {
          attempt: number
          body: string
          deep_link: string
          delivery_id: string
          notification_id: string
          payload: Json
          platform: Database["public"]["Enums"]["push_platform"]
          push_token_id: string
          title: string
          token: string
        }[]
      }
      comment_page: {
        Args: { p_cursor?: string; p_limit?: number; p_post_id: string }
        Returns: Json
      }
      community_roster: {
        Args: { p_community_id: string; p_limit?: number }
        Returns: Json
      }
      complete_media_removals: {
        Args: { p_error?: string; p_paths: string[] }
        Returns: number
      }
      complete_media_upload: {
        Args: {
          p_duration_ms?: number
          p_height?: number
          p_position?: number
          p_post_id?: string
          p_poster_path?: string
          p_upload_id: string
          p_width?: number
        }
        Returns: string
      }
      complete_onboarding: {
        Args: { p_genres?: string[]; p_step?: number; p_worlds?: string[] }
        Returns: {
          account_status: Database["public"]["Enums"]["account_status"]
          auth_sub: string | null
          avatar_path: string | null
          banner_url: string | null
          bio: string | null
          comment_count: number
          created_at: string
          deleted_at: string | null
          display_name: string
          exclude_from_competitions: boolean
          favorite_genres: string[]
          favorite_title_ids: string[]
          featured_badge_ids: string[]
          follower_count: number
          following_count: number
          handle: string
          id: string
          is_ai: boolean
          is_banned: boolean
          is_founder: boolean
          is_private: boolean
          onboarding_completed: boolean
          onboarding_genres: string[]
          onboarding_intent: string | null
          onboarding_step: number
          post_count: number
          role: Database["public"]["Enums"]["profile_role"]
          suspended_until: string | null
          updated_at: string
          verification_note: string | null
          verification_tier: string
          verified: boolean
          verified_at: string | null
          verified_by: string | null
          worlds: string[]
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_community_room: {
        Args: {
          p_cover_tone?: string
          p_description?: string
          p_fandom: string
          p_name: string
        }
        Returns: Json
      }
      create_hallyu_event: {
        Args: {
          p_description?: string
          p_duration_minutes?: number
          p_episode?: number
          p_event_kind?: string
          p_is_featured?: boolean
          p_prediction_options?: Json
          p_prediction_question?: string
          p_season?: number
          p_starts_at?: string
          p_subtitle?: string
          p_title: string
          p_title_id?: string
          p_world?: string
        }
        Returns: string
      }
      create_post_poll: {
        Args: {
          p_hours?: number
          p_options: string[]
          p_post_id: string
          p_question: string
        }
        Returns: Json
      }
      current_account_profile_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      current_profile_id: { Args: Record<PropertyKey, never>; Returns: string }
      decode_feed_cursor: {
        Args: { p_cursor: string }
        Returns: {
          created_at: string
          id: string
          rank_key: number
        }[]
      }
      delete_account: { Args: Record<PropertyKey, never>; Returns: Json }
      delete_watch_entry: { Args: { p_entry_id: string }; Returns: boolean }
      disable_all_push_tokens: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      disable_push_token: { Args: { p_token_id: string }; Returns: boolean }
      discover_catalog: {
        Args: {
          p_genre?: string
          p_limit?: number
          p_min_rating?: number
          p_min_year?: number
          p_offset?: number
          p_provider?: string
          p_sort?: string
          p_status?: string
          p_world?: string
        }
        Returns: {
          airs_on: string | null
          backdrop_url: string | null
          catalog_missing_count: number
          catalog_synced_at: string | null
          catalog_unavailable_at: string | null
          community_rating: number | null
          content_hash: string | null
          created_at: string
          end_year: number | null
          episode_count: number
          external_id: string
          first_air_date: string | null
          follower_count: number
          genres: string[]
          id: string
          last_air_date: string | null
          media_type: Database["public"]["Enums"]["media_type"]
          network: string | null
          next_episode_at: string | null
          origin_country: string[]
          original_language: string | null
          original_title: string | null
          popularity: number | null
          poster_url: string | null
          provider_data: NonNullable<Json>
          provider_id: string
          runtime_minutes: number | null
          search_document: unknown
          season_count: number
          status: Database["public"]["Enums"]["title_status"]
          streaming_on: string[]
          synopsis: string | null
          tags: string[]
          title: string
          tone: string | null
          trailer_url: string | null
          updated_at: string
          vote_average: number | null
          vote_count: number
          world: string
          year: number
        }[]
        SetofOptions: {
          from: "*"
          to: "titles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      encode_feed_cursor: {
        Args: { p_created_at: string; p_id: string; p_rank_key: number }
        Returns: string
      }
      enqueue_notification: {
        Args: {
          p_actor_ids?: string[]
          p_body?: string
          p_collection_id?: string
          p_comment_id?: string
          p_community_id?: string
          p_dedupe_key: string
          p_deep_link?: string
          p_episode?: number
          p_expires_at?: string
          p_group: Database["public"]["Enums"]["notification_group"]
          p_kind: Database["public"]["Enums"]["notification_kind"]
          p_post_id?: string
          p_recipient: string
          p_scheduled_for?: string
          p_title?: string
          p_title_id?: string
        }
        Returns: string
      }
      ensure_client_person: {
        Args: {
          p_bio?: string
          p_external_id: string
          p_korean_name?: string
          p_name?: string
          p_photo_url?: string
        }
        Returns: string
      }
      ensure_client_title: {
        Args: {
          p_backdrop_url?: string
          p_episode_count?: number
          p_external_id: string
          p_genres?: string[]
          p_media_type?: Database["public"]["Enums"]["media_type"]
          p_network?: string
          p_original_title?: string
          p_poster_url?: string
          p_runtime_minutes?: number
          p_status?: Database["public"]["Enums"]["title_status"]
          p_streaming_on?: string[]
          p_synopsis?: string
          p_title?: string
          p_tone?: string
          p_trailer_url?: string
          p_vote_average?: number
          p_world?: string
          p_year?: number
        }
        Returns: string
      }
      ensure_event_partition: { Args: { p_month?: string }; Returns: string }
      escalate_report: {
        Args: { p_note: string; p_report_id: string; p_to_role?: string }
        Returns: boolean
      }
      evaluate_early_member_awards: {
        Args: { p_user_id: string }
        Returns: Json
      }
      evaluate_member_achievements: {
        Args: { p_user_id: string }
        Returns: Json
      }
      fail_media_upload: {
        Args: { p_error?: string; p_upload_id: string }
        Returns: boolean
      }
      fanout_due_notifications: { Args: { p_limit?: number }; Returns: number }
      fanout_notification: {
        Args: { p_notification_id: string }
        Returns: number
      }
      feed_page: {
        Args: {
          p_community_id?: string
          p_cursor?: string
          p_limit?: number
          p_scope?: string
          p_title_id?: string
          p_world?: string
        }
        Returns: Json
      }
      feed_posts: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_scope?: string
          p_title_id?: string
          p_world?: string
        }
        Returns: {
          author_id: string
          body: string
          comment_count: number
          community_id: string | null
          created_at: string
          cried_count: number
          deleted_at: string | null
          edited_at: string | null
          episode: number | null
          furious_count: number
          hashtags: string[]
          hidden_at: string | null
          id: string
          kind: Database["public"]["Enums"]["discussion_kind"] | null
          laughed_count: number
          loved_count: number
          mentions: string[]
          rating: number | null
          save_count: number
          screamed_count: number
          search_document: unknown
          season: number | null
          secondary_title_id: string | null
          share_count: number
          spoiler: Database["public"]["Enums"]["spoiler_level"]
          state: Database["public"]["Enums"]["content_state"]
          swooned_count: number
          title: string | null
          title_id: string | null
          type: Database["public"]["Enums"]["post_type"]
          updated_at: string
          verdict: string | null
          visibility: Database["public"]["Enums"]["visibility"]
          world: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "posts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      generate_handle: {
        Args: { source: string; user_id?: string }
        Returns: string
      }
      genres_search_text: { Args: { p_genres: string[] }; Returns: string }
      get_bootstrap: { Args: Record<PropertyKey, never>; Returns: Json }
      get_community_detail: { Args: { p_community_id: string }; Returns: Json }
      get_community_pulse: {
        Args: { p_limit?: number; p_world?: string }
        Returns: Json
      }
      get_feed_bundle: {
        Args: {
          p_community_id?: string
          p_cursor?: string
          p_limit?: number
          p_scope?: string
          p_title_id?: string
          p_world?: string
        }
        Returns: Json
      }
      get_home_discovery: {
        Args: { p_limit?: number; p_worlds?: string[] }
        Returns: Json
      }
      get_latest_app_release: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_latest_app_release_url: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_person_detail: { Args: { p_person_id: string }; Returns: Json }
      get_post_polls: { Args: { p_post_ids: string[] }; Returns: Json }
      get_post_thread: {
        Args: { p_comment_limit?: number; p_post_id: string }
        Returns: Json
      }
      get_profile_by_handle: { Args: { p_handle: string }; Returns: Json }
      get_public_collections: { Args: { p_limit?: number }; Returns: Json }
      get_staff_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      get_title_discovery: { Args: { p_title_id: string }; Returns: Json }
      get_user_recognition: { Args: { p_user_id?: string }; Returns: Json }
      get_world_discoveries: { Args: { p_limit?: number }; Returns: Json }
      grant_video_access: {
        Args: {
          p_monthly_byte_budget?: number
          p_note?: string
          p_user: string
        }
        Returns: {
          created_at: string
          granted_at: string
          granted_by: string | null
          monthly_byte_budget: number
          note: string | null
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "video_creators"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      hallyu_operator_claim_task: {
        Args: { p_lease_owner: string; p_lease_seconds?: number }
        Returns: {
          attempt_count: number
          available_at: string
          conversation_id: string | null
          created_at: string
          destination_id: string | null
          destination_type: string | null
          error_code: string | null
          error_detail: string | null
          finished_at: string | null
          id: string
          idempotency_key: string
          input: NonNullable<Json>
          lease_expires_at: string | null
          lease_owner: string | null
          max_attempts: number
          model: string | null
          provider: string | null
          requester_profile_id: string | null
          result: Json | null
          source_event_id: string | null
          status: string
          task_type: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "hallyu_operator_tasks"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      hallyu_operator_member_context: {
        Args: {
          p_conversation_id: string
          p_inbound_message_id: string
          p_limit?: number
        }
        Returns: Json
      }
      hallyu_operator_public_context: {
        Args: { p_comment_id: string; p_limit?: number }
        Returns: Json
      }
      hallyu_operator_send_ai_reply: {
        Args: {
          p_body: string
          p_inbound_message_id: string
          p_task_id: string
        }
        Returns: Json
      }
      hallyu_operator_send_public_reply: {
        Args: { p_body: string; p_comment_id: string; p_task_id: string }
        Returns: Json
      }
      hallyu_operator_verify_worker_token: {
        Args: { p_token: string }
        Returns: boolean
      }
      handle_is_available: { Args: { p_handle: string }; Returns: boolean }
      internal_issue_badge: {
        Args: {
          p_actor_id?: string
          p_badge_id: string
          p_note?: string
          p_serial?: number
          p_source?: string
          p_user_id: string
        }
        Returns: string
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_moderator: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_non_scripted_noise: {
        Args: {
          p_title: Omit<
            Database["public"]["Tables"]["titles"]["Row"],
            Database["public"]["Tables"]["titles"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      is_valid_time_zone: { Args: { p_zone: string }; Returns: boolean }
      job_claim: {
        Args: { p_job: string; p_run_key: string }
        Returns: {
          attempt: number
          did_claim: boolean
          id: string
        }[]
      }
      job_complete: {
        Args: {
          p_error?: string
          p_items_processed?: number
          p_run_id: string
          p_status: string
        }
        Returns: undefined
      }
      job_expire_notifications: {
        Args: { p_retention?: string }
        Returns: {
          deliveries_removed: number
          notifications_removed: number
          read_removed: number
        }[]
      }
      job_prune_stale_catalog: {
        Args: Record<PropertyKey, never>
        Returns: {
          titles_available: number
          titles_parked: number
        }[]
      }
      job_queue_new_episodes: {
        Args: { p_from_date?: string; p_to_date?: string }
        Returns: number
      }
      job_queue_title_updates: { Args: { p_limit?: number }; Returns: number }
      job_queue_upcoming_episodes: {
        Args: { p_from_date?: string; p_limit?: number; p_to_date?: string }
        Returns: number
      }
      job_recompute_community_post_counts: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      job_reconcile_catalog_status: {
        Args: { p_limit?: number }
        Returns: number
      }
      job_reconcile_episode_schedule: {
        Args: { p_limit?: number }
        Returns: number
      }
      job_reconcile_media: {
        Args: { p_user_retention?: string }
        Returns: Json
      }
      job_reconcile_moderation: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      job_refresh_trending: { Args: { p_world?: string }; Returns: number }
      job_release_stale: { Args: { p_older_than?: string }; Returns: number }
      join_community: {
        Args: { p_community_id: string; p_on?: boolean }
        Returns: Json
      }
      list_conversations: { Args: { p_limit?: number }; Returns: Json }
      list_direct_messages:
        | { Args: { p_limit?: number; p_peer_handle: string }; Returns: Json }
        | {
            Args: { p_before: string; p_limit: number; p_peer_handle: string }
            Returns: Json
          }
      list_follow_requests: { Args: Record<PropertyKey, never>; Returns: Json }
      list_hallyu_events: {
        Args: { p_limit?: number; p_world?: string }
        Returns: Json
      }
      list_support_tickets: {
        Args: { p_limit?: number; p_status?: string }
        Returns: Json
      }
      log_reading: {
        Args: {
          p_book_id: string
          p_client_key?: string
          p_pages: number
          p_read_on: string
        }
        Returns: Json
      }
      log_watch: {
        Args: {
          p_client_key?: string
          p_episode?: number
          p_note?: string
          p_rating?: number
          p_season?: number
          p_source?: string
          p_title_id: string
          p_watched_on: string
        }
        Returns: Json
      }
      log_watch_batch: { Args: { p_rows: Json }; Returns: Json }
      mark_conversation_read: {
        Args: { p_peer_handle: string }
        Returns: number
      }
      mark_notifications_read: {
        Args: {
          p_group?: Database["public"]["Enums"]["notification_group"]
          p_ids?: string[]
        }
        Returns: number
      }
      media_drop_missing_objects: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      media_remove_orphans: {
        Args: { p_older_than?: string; p_user_older_than?: string }
        Returns: {
          objects_queued: number
          uploads_purged: number
        }[]
      }
      member_time_zone: { Args: { p_user_id: string }; Returns: string }
      merge_preferences: {
        Args: { p_patch: Json }
        Returns: {
          autoplay: Database["public"]["Enums"]["autoplay_mode"]
          created_at: string
          data_saver: boolean
          guidelines_accepted: boolean
          guidelines_accepted_at: string | null
          language: string
          muted_words: string[]
          notify_episodes: boolean
          notify_highlights: boolean
          notify_social: boolean
          notify_system: boolean
          one_tap_reactions: boolean
          personalization: boolean
          protection: Database["public"]["Enums"]["protection_level"]
          quiet_hours: boolean
          reduce_motion: boolean
          terms_version: number
          true_black: boolean
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_preferences"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      moderate_community_post: {
        Args: { p_action: string; p_post_id: string; p_reason?: string }
        Returns: Database["public"]["Enums"]["content_state"]
      }
      moderate_content: {
        Args: {
          p_action: string
          p_reason?: string
          p_report_id?: string
          p_target_id: string
          p_target_type: string
        }
        Returns: Database["public"]["Enums"]["content_state"]
      }
      moderation_history: {
        Args: {
          p_limit?: number
          p_target_id: string
          p_target_type: Database["public"]["Enums"]["moderation_target"]
        }
        Returns: {
          action: Database["public"]["Enums"]["moderation_action_kind"]
          actor_handle: string | null
          actor_id: string | null
          created_at: string
          detail: NonNullable<Json>
          id: string
          reason: string | null
          report_id: string | null
          reverses_id: string | null
          target_id: string
          target_type: Database["public"]["Enums"]["moderation_target"]
        }[]
        SetofOptions: {
          from: "*"
          to: "moderation_actions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      moderation_queue: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_status?: Database["public"]["Enums"]["report_status"]
        }
        Returns: Json
      }
      my_verification_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      my_video_access_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      nari_identity_bundle: { Args: Record<PropertyKey, never>; Returns: Json }
      notification_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      notify_all_members: {
        Args: {
          p_body: string
          p_dedupe_prefix?: string
          p_deep_link?: string
          p_group: Database["public"]["Enums"]["notification_group"]
          p_kind: Database["public"]["Enums"]["notification_kind"]
          p_title: string
        }
        Returns: number
      }
      notify_at_for: {
        Args: { p_moment: string; p_user_id: string }
        Returns: string
      }
      notify_recipient: {
        Args: {
          p_actor_ids?: string[]
          p_body?: string
          p_collection_id?: string
          p_comment_id?: string
          p_community_id?: string
          p_episode?: number
          p_group: Database["public"]["Enums"]["notification_group"]
          p_kind: Database["public"]["Enums"]["notification_kind"]
          p_post_id?: string
          p_recipient: string
          p_title?: string
          p_title_id?: string
        }
        Returns: undefined
      }
      operator_action_target: {
        Args: { p_action: string; p_args: Json; p_lock?: boolean }
        Returns: Json
      }
      operator_active_constitution: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      operator_audit_write: {
        Args: {
          p_action: string
          p_actor?: string
          p_actor_type?: string
          p_details?: Json
          p_outcome: string
          p_resource_id?: string
          p_resource_type?: string
          p_task?: string
        }
        Returns: number
      }
      operator_ban_member: {
        Args: { p_profile_id: string; p_reason: string }
        Returns: Json
      }
      operator_campaign_action_cancel: {
        Args: { p_action: string }
        Returns: Json
      }
      operator_campaign_action_sweep: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      operator_campaign_ballot_launch: {
        Args: {
          p_campaign: string
          p_closes: string
          p_key: string
          p_month?: string
          p_options: string[]
          p_question: string
          p_version: number
        }
        Returns: Json
      }
      operator_campaign_ballot_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      operator_campaign_finish: {
        Args: { p_campaign: string; p_cancel?: boolean; p_version: number }
        Returns: Json
      }
      operator_campaign_report: { Args: { p_campaign: string }; Returns: Json }
      operator_campaign_save: {
        Args: {
          p_description: string
          p_ends_at: string
          p_expected_version: number
          p_id: string
          p_kind: string
          p_name: string
          p_objective: string
          p_starts_at: string
          p_status: string
          p_timezone: string
        }
        Returns: Json
      }
      operator_campaign_schedule: {
        Args: {
          p_at: string
          p_body: string
          p_campaign: string
          p_count?: number
          p_expected_version: number
          p_repeat_days?: number
          p_series: string
          p_timezone: string
        }
        Returns: Json
      }
      operator_cancel_task: {
        Args: { p_actor_id?: string; p_reason?: string; p_task_id: string }
        Returns: boolean
      }
      operator_claim_task: {
        Args: { p_limit?: number; p_worker: string }
        Returns: {
          attempt_count: number
          available_at: string
          cancelled_at: string | null
          cancelled_by: string | null
          conversation_id: string | null
          created_at: string
          destination_id: string | null
          destination_type: string | null
          error_code: string | null
          error_detail: string | null
          fallback_used: boolean
          finished_at: string | null
          id: string
          idempotency_key: string | null
          input: NonNullable<Json>
          lease_expires_at: string | null
          lease_owner: string | null
          max_attempts: number
          model: string | null
          model_substituted: boolean
          priority: number
          provider: string | null
          requested_model: string | null
          requested_provider: string | null
          requester_profile_id: string | null
          result: Json | null
          served_model: string | null
          served_provider: string | null
          source_event_id: string | null
          started_at: string | null
          status: string
          substitution_reason: string | null
          task_type: string
          updated_at: string
          verification_summary: NonNullable<Json>
        }[]
        SetofOptions: {
          from: "*"
          to: "operator_task"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      operator_claim_task_by_id: {
        Args: { p_task: string; p_worker: string }
        Returns: {
          attempt_count: number
          available_at: string
          cancelled_at: string | null
          cancelled_by: string | null
          conversation_id: string | null
          created_at: string
          destination_id: string | null
          destination_type: string | null
          error_code: string | null
          error_detail: string | null
          fallback_used: boolean
          finished_at: string | null
          id: string
          idempotency_key: string | null
          input: NonNullable<Json>
          lease_expires_at: string | null
          lease_owner: string | null
          max_attempts: number
          model: string | null
          model_substituted: boolean
          priority: number
          provider: string | null
          requested_model: string | null
          requested_provider: string | null
          requester_profile_id: string | null
          result: Json | null
          served_model: string | null
          served_provider: string | null
          source_event_id: string | null
          started_at: string | null
          status: string
          substitution_reason: string | null
          task_type: string
          updated_at: string
          verification_summary: NonNullable<Json>
        }[]
        SetofOptions: {
          from: "*"
          to: "operator_task"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      operator_complete_task: {
        Args: { p_result?: Json; p_task: string }
        Returns: undefined
      }
      operator_constitution_publish: {
        Args: { p_body: string; p_version: string }
        Returns: string
      }
      operator_consume_approval: {
        Args: {
          p_action: string
          p_approval: string
          p_arguments: Json
          p_task: string
        }
        Returns: boolean
      }
      operator_consume_approval_lease_v102: {
        Args: {
          p_action: string
          p_approval: string
          p_arguments: Json
          p_task: string
        }
        Returns: boolean
      }
      operator_conversation_context: {
        Args: { p_conversation: string; p_limit?: number }
        Returns: Json
      }
      operator_create_post: {
        Args: {
          p_body: string
          p_hashtags?: string[]
          p_kind?: string
          p_spoiler?: string
          p_title: string
          p_type?: string
          p_visibility?: string
          p_world?: string
        }
        Returns: Json
      }
      operator_create_task: {
        Args: {
          p_conversation?: string
          p_destination_id?: string
          p_destination_type?: string
          p_idempotency_key?: string
          p_input?: Json
          p_priority?: number
          p_requester?: string
          p_source_event?: string
          p_task_type: string
        }
        Returns: string
      }
      operator_decide_approval: {
        Args: { p_approval: string; p_decision: string; p_note?: string }
        Returns: Json
      }
      operator_enqueue_event: {
        Args: {
          p_actor?: string
          p_conversation?: string
          p_destination_id?: string
          p_destination_type?: string
          p_event_type: string
          p_external_event_id?: string
          p_idempotency_key: string
          p_payload?: Json
          p_source: string
        }
        Returns: string
      }
      operator_ensure_conversation: {
        Args: {
          p_channel: string
          p_member: string
          p_subject?: string
          p_thread?: string
        }
        Returns: string
      }
      operator_execute_approved: {
        Args: {
          p_action: string
          p_approval: string
          p_arguments: Json
          p_task: string
        }
        Returns: Json
      }
      operator_expire_suspensions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      operator_fail_task: {
        Args: {
          p_error_code: string
          p_error_detail?: string
          p_retryable?: boolean
          p_task: string
        }
        Returns: string
      }
      operator_get_dm_workspace_state: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      operator_heartbeat:
        | {
            Args: { p_meta?: Json; p_version?: string; p_worker: string }
            Returns: undefined
          }
        | {
            Args: {
              p_last_error?: string
              p_meta?: Json
              p_processed?: number
              p_version?: string
              p_worker: string
            }
            Returns: undefined
          }
      operator_is_staff: { Args: { p_profile: string }; Returns: boolean }
      operator_knowledge_edit: {
        Args: {
          p_active?: boolean
          p_body: string
          p_expected_version: number
          p_slug: string
          p_source_url: string
          p_tags: string[]
          p_title: string
          p_visibility: string
        }
        Returns: number
      }
      operator_knowledge_for_task: {
        Args: { p_limit?: number; p_query: string; p_task: string }
        Returns: {
          body: string
          score: number
          slug: string
          source_url: string
          title: string
          updated_at: string
          version: number
        }[]
      }
      operator_knowledge_search: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          body: string
          score: number
          slug: string
          title: string
        }[]
      }
      operator_memory_expire: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      operator_moderate_content: {
        Args: {
          p_action: string
          p_case_id?: string
          p_reason?: string
          p_target_id: string
          p_target_type: string
        }
        Returns: Json
      }
      operator_moderation_queue: { Args: { p_limit?: number }; Returns: Json }
      operator_my_memory: {
        Args: { p_delete?: boolean; p_key?: string; p_value?: string }
        Returns: Json
      }
      operator_notify_approved: {
        Args: {
          p_audience: string
          p_body: string
          p_staff: string
          p_task: string
          p_title: string
          p_world?: string
        }
        Returns: Json
      }
      operator_platform_analytics: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      operator_provider_secret: {
        Args: { p_provider: string }
        Returns: string
      }
      operator_record_usage: {
        Args: {
          p_error_code?: string
          p_estimated_cost?: number
          p_http_status?: number
          p_input_tokens?: number
          p_latency_ms?: number
          p_model: string
          p_outcome: string
          p_output_tokens?: number
          p_provider: string
          p_task?: string
          p_total_tokens?: number
        }
        Returns: undefined
      }
      operator_recover_stale_tasks: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      operator_redispatch_queued: {
        Args: { p_limit?: number }
        Returns: number
      }
      operator_request_approval: {
        Args: {
          p_action: string
          p_detail?: Json
          p_required_role?: string
          p_task: string
        }
        Returns: string
      }
      operator_require_service: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      operator_restore_member: {
        Args: { p_profile_id: string; p_reason?: string }
        Returns: Json
      }
      operator_scheduler_sweep: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      operator_scheduler_tick: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      operator_send_staff_message: {
        Args: { p_body: string; p_conversation: string; p_task?: string }
        Returns: Json
      }
      operator_set_active_model: {
        Args: { p_actor: string; p_model: string; p_provider: string }
        Returns: Json
      }
      operator_set_conversation_preferences: {
        Args: {
          p_allow_failover?: boolean
          p_conversation_id?: string
          p_preferred_model?: string
          p_preferred_provider?: string
          p_routing_mode?: string
          p_set_global_default?: boolean
          p_voice_reply_enabled?: boolean
        }
        Returns: Json
      }
      operator_staff_profile_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      operator_stage4_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      operator_suspend_member: {
        Args: { p_days?: number; p_profile_id: string; p_reason: string }
        Returns: Json
      }
      operator_transition_task: {
        Args: { p_note?: string; p_status: string; p_task: string }
        Returns: string
      }
      operator_verify_worker: { Args: { p_token: string }; Returns: boolean }
      operator_voice_reserve: {
        Args: { p_action: string; p_actor: string; p_model: string }
        Returns: string
      }
      profile_awards_json: { Args: { p_user_id: string }; Returns: Json }
      publish_app_release: {
        Args: {
          p_file_size_bytes: number
          p_git_commit: string
          p_is_mandatory?: boolean
          p_min_supported_version?: number
          p_release_notes: string
          p_sha256: string
          p_version_code: number
          p_version_name: string
        }
        Returns: string
      }
      purge_deleted_accounts: {
        Args: { retention?: string }
        Returns: {
          profiles_purged: number
          storage_objects_queued: number
        }[]
      }
      queue_media_removal: {
        Args: {
          p_paths: string[]
          p_reason: Database["public"]["Enums"]["media_removal_reason"]
          p_requested_by?: string
        }
        Returns: number
      }
      rate_title: {
        Args: { p_score: number; p_title_id: string }
        Returns: Json
      }
      recently_released_titles: {
        Args: { p_limit?: number; p_offset?: number; p_world?: string }
        Returns: {
          backdrop_url: string
          episode_count: number
          follower_count: number
          genres: string[]
          id: string
          last_air_date: string
          media_type: Database["public"]["Enums"]["media_type"]
          poster_url: string
          season_count: number
          synopsis: string
          title: string
          vote_average: number
          world: string
          year: number
        }[]
      }
      recommended_titles: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          backdrop_note: string
          backdrop_url: string
          follower_count: number
          genres: string[]
          id: string
          lifecycle: Database["public"]["Enums"]["catalog_lifecycle"]
          media_type: Database["public"]["Enums"]["media_type"]
          next_episode_at: string
          poster_url: string
          score: number
          synopsis: string
          title: string
          world: string
          year: number
        }[]
      }
      record_event: {
        Args: {
          p_anonymous_id?: string
          p_app_version?: string
          p_name: string
          p_platform?: string
          p_properties?: Json
          p_session_id?: string
        }
        Returns: number
      }
      record_moderation_action: {
        Args: {
          p_action: Database["public"]["Enums"]["moderation_action_kind"]
          p_detail?: Json
          p_reason?: string
          p_report_id?: string
          p_reverses_id?: string
          p_target_id: string
          p_target_type: Database["public"]["Enums"]["moderation_target"]
        }
        Returns: string
      }
      record_share: {
        Args: {
          p_channel?: Database["public"]["Enums"]["share_channel"]
          p_post_id: string
        }
        Returns: Json
      }
      refresh_trending: {
        Args: { p_window?: string; p_world?: string }
        Returns: number
      }
      register_profile: {
        Args: { p_display_name: string; p_handle: string }
        Returns: string
      }
      register_push_token:
        | {
            Args: {
              p_app_version?: string
              p_device_name?: string
              p_locale?: string
              p_platform: Database["public"]["Enums"]["push_platform"]
              p_token: string
            }
            Returns: string
          }
        | {
            Args: {
              p_app_version: string
              p_device_name: string
              p_locale: string
              p_platform: Database["public"]["Enums"]["push_platform"]
              p_time_zone: string
              p_token: string
            }
            Returns: string
          }
      remove_community_member: {
        Args: { p_community_id: string; p_reason?: string; p_user_id: string }
        Returns: boolean
      }
      report_content: {
        Args: {
          p_detail?: string
          p_reason: string
          p_target_id: string
          p_target_type: string
        }
        Returns: string
      }
      report_delivery: {
        Args: {
          p_delivery_id: string
          p_error?: string
          p_invalid?: boolean
          p_provider_message_id?: string
          p_sent: boolean
        }
        Returns: undefined
      }
      request_video_access: { Args: { p_note?: string }; Returns: string }
      require_community_admin: {
        Args: { p_community_id: string }
        Returns: undefined
      }
      require_moderator: { Args: { p_action?: string }; Returns: string }
      resolve_report: {
        Args: {
          p_content_action?: string
          p_outcome: string
          p_report_id: string
          p_resolution: string
        }
        Returns: Json
      }
      resolve_support_ticket: {
        Args: { p_staff_note?: string; p_status: string; p_ticket_id: string }
        Returns: boolean
      }
      respond_follow_request: {
        Args: { p_accept: boolean; p_requester_id: string }
        Returns: Json
      }
      review_membership_request: {
        Args: {
          p_approve: boolean
          p_community_id: string
          p_note?: string
          p_user_id: string
        }
        Returns: Database["public"]["Enums"]["membership_status"]
      }
      review_video_access_request: {
        Args: {
          p_approve: boolean
          p_monthly_byte_budget?: number
          p_note?: string
          p_request_id: string
        }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          note: string | null
          status: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "video_access_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      revoke_video_access: {
        Args: { p_reason?: string; p_user: string }
        Returns: {
          created_at: string
          granted_at: string
          granted_by: string | null
          monthly_byte_budget: number
          note: string | null
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "video_creators"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      run_scheduled_jobs: {
        Args: { p_jobs?: string[] }
        Returns: {
          error: string
          items: number
          job: string
          run_id: string
          status: string
        }[]
      }
      search_all: {
        Args: { p_per_type?: number; p_query: string; p_world?: string }
        Returns: Json
      }
      search_collections: {
        Args: { p_limit?: number; p_offset?: number; p_query: string }
        Returns: {
          description: string
          follower_count: number
          id: string
          item_count: number
          owner_handle: string
          owner_id: string
          rank: number
          title: string
          visibility: Database["public"]["Enums"]["visibility"]
        }[]
      }
      search_communities: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_query: string
          p_world?: string
        }
        Returns: {
          cover_tone: string
          cover_url: string
          description: string
          fandom: string
          id: string
          is_official: boolean
          joined: boolean
          member_count: number
          name: string
          post_count: number
          rank: number
        }[]
      }
      search_members: {
        Args: { p_limit?: number; p_offset?: number; p_query: string }
        Returns: {
          avatar_path: string
          display_name: string
          follower_count: number
          following_count: number
          handle: string
          id: string
          is_private: boolean
          post_count: number
          rank: number
          verified: boolean
          worlds: string[]
        }[]
      }
      search_people: {
        Args: { p_limit?: number; p_offset?: number; p_query: string }
        Returns: {
          follower_count: number
          id: string
          known_for: Json
          known_for_count: number
          korean_name: string
          name: string
          photo_url: string
          rank: number
        }[]
      }
      search_suggestions: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          id: string
          kind: string
          label: string
          subtitle: string
        }[]
      }
      search_titles: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_query: string
          p_world?: string
        }
        Returns: {
          airs_on: string | null
          backdrop_url: string | null
          catalog_missing_count: number
          catalog_synced_at: string | null
          catalog_unavailable_at: string | null
          community_rating: number | null
          content_hash: string | null
          created_at: string
          end_year: number | null
          episode_count: number
          external_id: string
          first_air_date: string | null
          follower_count: number
          genres: string[]
          id: string
          last_air_date: string | null
          media_type: Database["public"]["Enums"]["media_type"]
          network: string | null
          next_episode_at: string | null
          origin_country: string[]
          original_language: string | null
          original_title: string | null
          popularity: number | null
          poster_url: string | null
          provider_data: NonNullable<Json>
          provider_id: string
          runtime_minutes: number | null
          search_document: unknown
          season_count: number
          status: Database["public"]["Enums"]["title_status"]
          streaming_on: string[]
          synopsis: string | null
          tags: string[]
          title: string
          tone: string | null
          trailer_url: string | null
          updated_at: string
          vote_average: number | null
          vote_count: number
          world: string
          year: number
        }[]
        SetofOptions: {
          from: "*"
          to: "titles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      send_admin_broadcast: {
        Args: { p_body: string; p_path?: string; p_title: string }
        Returns: number
      }
      send_ceo_broadcast: {
        Args: {
          p_body: string
          p_deep_link?: string
          p_title: string
          p_world?: string
        }
        Returns: Json
      }
      send_direct_message:
        | {
            Args: {
              p_body: string
              p_recipient_handle: string
              p_shared_drama_id?: string
              p_shared_post_id?: string
            }
            Returns: Json
          }
        | { Args: { p_body: string; p_recipient_id: string }; Returns: Json }
      send_nari_direct_message: {
        Args: {
          p_body: string
          p_message_type?: string
          p_rich_content?: Json
          p_shared_drama_id?: string
          p_shared_post_id?: string
        }
        Returns: Json
      }
      send_test_notification: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      set_block: {
        Args: { p_on: boolean; p_user_id: string }
        Returns: boolean
      }
      set_community_role: {
        Args: { p_community_id: string; p_role: string; p_user_id: string }
        Returns: string
      }
      set_featured_badges: {
        Args: { p_badge_ids: string[] }
        Returns: string[]
      }
      set_follow: {
        Args: { p_kind: string; p_on: boolean; p_target_id: string }
        Returns: boolean
      }
      set_mute: {
        Args: { p_kind: string; p_on: boolean; p_target_id: string }
        Returns: boolean
      }
      set_title_alert: {
        Args: { p_on?: boolean; p_title_id: string }
        Returns: boolean
      }
      shelf_add_book: {
        Args: {
          p_authors?: string[]
          p_cover_url?: string
          p_external_id: string
          p_first_publish_year?: number
          p_isbn13?: string
          p_page_count?: number
          p_shelf?: string
          p_source?: string
          p_title: string
        }
        Returns: string
      }
      shelf_add_manual_book: {
        Args: {
          p_authors?: string[]
          p_client_key: string
          p_cover_url?: string
          p_first_publish_year?: number
          p_isbn13?: string
          p_note?: string
          p_page_count?: number
          p_shelf?: string
          p_title: string
        }
        Returns: string
      }
      shelf_book_logs: { Args: { p_book_id: string }; Returns: Json }
      shelf_delete_reading_log: { Args: { p_log_id: string }; Returns: Json }
      shelf_move: {
        Args: {
          p_book_id: string
          p_note?: string
          p_rating?: number
          p_shelf: string
        }
        Returns: boolean
      }
      shelf_page: { Args: { p_year?: number }; Returns: Json }
      shelf_remove: { Args: { p_book_id: string }; Returns: boolean }
      shelf_set_progress: {
        Args: { p_book_id: string; p_page: number }
        Returns: Json
      }
      shelf_update_details: {
        Args: { p_book_id: string; p_patch: Json }
        Returns: boolean
      }
      slugify_handle: { Args: { source: string }; Returns: string }
      staff_grant_video_by_handle: {
        Args: { p_budget_mb?: number; p_handle: string; p_note?: string }
        Returns: Json
      }
      storage_owner: { Args: { name: string }; Returns: string }
      submit_support_ticket: {
        Args: {
          p_app_version?: string
          p_category: string
          p_description: string
          p_diagnostics?: Json
          p_platform?: string
          p_reporter_email?: string
          p_route_name?: string
          p_screenshot_url?: string
          p_subject: string
        }
        Returns: string
      }
      submit_verification_request: {
        Args: {
          p_category?: string
          p_evidence_links?: string[]
          p_requested_tier?: string
          p_statement?: string
        }
        Returns: string
      }
      suspend_user: {
        Args: { p_days?: number; p_reason: string; p_user_id: string }
        Returns: Json
      }
      sync_my_recognition: { Args: Record<PropertyKey, never>; Returns: Json }
      title_audience: { Args: { p_title_id: string }; Returns: string[] }
      title_search_rank: {
        Args: {
          p_lifecycle?: Database["public"]["Enums"]["catalog_lifecycle"]
          p_original_title: string
          p_query: string
          p_search_document: unknown
          p_title: string
        }
        Returns: number
      }
      titles_needing_refresh: {
        Args: { p_limit?: number; p_world?: string }
        Returns: {
          external_id: string
          media_type: Database["public"]["Enums"]["media_type"]
          priority: number
          provider_id: string
          reason: string
          status: Database["public"]["Enums"]["title_status"]
          title_id: string
        }[]
      }
      toggle_event_rsvp: {
        Args: { p_event_id: string; p_going?: boolean; p_prediction?: number }
        Returns: Json
      }
      toggle_favorite_title: {
        Args: { p_on?: boolean; p_title_id: string }
        Returns: Json
      }
      toggle_reaction: {
        Args: {
          p_kind: Database["public"]["Enums"]["reaction_kind"]
          p_target_id: string
          p_target_type: string
        }
        Returns: Json
      }
      toggle_save: { Args: { p_post_id: string }; Returns: boolean }
      top_rated_titles: {
        Args: { p_limit?: number; p_world?: string }
        Returns: {
          airs_on: string | null
          backdrop_url: string | null
          catalog_missing_count: number
          catalog_synced_at: string | null
          catalog_unavailable_at: string | null
          community_rating: number | null
          content_hash: string | null
          created_at: string
          end_year: number | null
          episode_count: number
          external_id: string
          first_air_date: string | null
          follower_count: number
          genres: string[]
          id: string
          last_air_date: string | null
          media_type: Database["public"]["Enums"]["media_type"]
          network: string | null
          next_episode_at: string | null
          origin_country: string[]
          original_language: string | null
          original_title: string | null
          popularity: number | null
          poster_url: string | null
          provider_data: NonNullable<Json>
          provider_id: string
          runtime_minutes: number | null
          search_document: unknown
          season_count: number
          status: Database["public"]["Enums"]["title_status"]
          streaming_on: string[]
          synopsis: string | null
          tags: string[]
          title: string
          tone: string | null
          trailer_url: string | null
          updated_at: string
          vote_average: number | null
          vote_count: number
          world: string
          year: number
        }[]
        SetofOptions: {
          from: "*"
          to: "titles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      tracker_badges: { Args: Record<PropertyKey, never>; Returns: Json }
      tracker_export: { Args: Record<PropertyKey, never>; Returns: Json }
      tracker_import_match: { Args: { p_items: Json }; Returns: Json }
      tracker_summary: { Args: { p_today?: string }; Returns: Json }
      transfer_community_ownership: {
        Args: { p_community_id: string; p_new_owner_id: string }
        Returns: boolean
      }
      trending_titles: {
        Args: {
          p_genre?: string
          p_lifecycle?: Database["public"]["Enums"]["catalog_lifecycle"][]
          p_limit?: number
          p_offset?: number
          p_world?: string
        }
        Returns: {
          backdrop_url: string
          episode_count: number
          follower_count: number
          genres: string[]
          id: string
          lifecycle: Database["public"]["Enums"]["catalog_lifecycle"]
          media_type: Database["public"]["Enums"]["media_type"]
          network: string
          next_episode_at: string
          original_title: string
          poster_url: string
          score: number
          season_count: number
          status: Database["public"]["Enums"]["title_status"]
          synopsis: string
          title: string
          vote_average: number
          world: string
          year: number
        }[]
      }
      unsuspend_user: {
        Args: { p_reason?: string; p_user_id: string }
        Returns: boolean
      }
      upcoming_titles: {
        Args: {
          p_days?: number
          p_limit?: number
          p_offset?: number
          p_world?: string
        }
        Returns: {
          backdrop_url: string
          first_air_date: string
          follower_count: number
          genres: string[]
          id: string
          media_type: Database["public"]["Enums"]["media_type"]
          network: string
          poster_url: string
          season_count: number
          synopsis: string
          title: string
          world: string
          year: number
        }[]
      }
      update_community_settings: {
        Args: {
          p_community_id: string
          p_cover_tone?: string
          p_cover_url?: string
          p_description?: string
          p_join_policy?: string
          p_locked?: boolean
          p_name?: string
        }
        Returns: {
          cover_tone: string
          cover_url: string | null
          created_at: string
          description: string
          drama_id: string | null
          fandom: string
          id: string
          is_locked: boolean
          is_official: boolean
          join_policy: string
          member_count: number
          name: string
          owner_id: string | null
          post_count: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "communities"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_watch_entry: {
        Args: { p_entry_id: string; p_patch: Json }
        Returns: Json
      }
      upsert_watchlist_item: {
        Args: {
          p_allow_rewind?: boolean
          p_episode?: number
          p_note?: string
          p_season?: number
          p_status?: Database["public"]["Enums"]["watch_status"]
          p_title_id: string
          p_total?: number
        }
        Returns: {
          added_at: string
          completed_at: string | null
          current_episode: number
          note: string | null
          season: number
          status: Database["public"]["Enums"]["watch_status"]
          title_id: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "watchlist_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      user_id: { Args: Record<PropertyKey, never>; Returns: string }
      video_access: { Args: { p_user?: string }; Returns: boolean }
      video_bytes_used_this_month: {
        Args: { p_user?: string }
        Returns: number
      }
      video_creator_roster: { Args: { p_limit?: number }; Returns: Json }
      video_quota: { Args: { p_user?: string }; Returns: Json }
      vote_post_poll: {
        Args: { p_option_index: number; p_post_id: string }
        Returns: Json
      }
      watch_diary_page: {
        Args: { p_before?: string; p_limit?: number }
        Returns: Json
      }
      watch_diary_page_keyset: {
        Args: {
          p_before_at?: string
          p_before_id?: string
          p_before_on?: string
          p_limit?: number
        }
        Returns: Json
      }
      world_leaders: {
        Args: Record<PropertyKey, never>
        Returns: {
          backdrop_url: string
          episode_count: number
          first_air_date: string
          follower_count: number
          genres: string[]
          id: string
          lifecycle: Database["public"]["Enums"]["catalog_lifecycle"]
          media_type: Database["public"]["Enums"]["media_type"]
          network: string
          next_episode_at: string
          original_title: string
          poster_url: string
          score: number
          season_count: number
          status: Database["public"]["Enums"]["title_status"]
          synopsis: string
          title: string
          vote_average: number
          world: string
          year: number
        }[]
      }
      year_review: { Args: { p_year?: number }; Returns: Json }
    }
    Enums: {
      account_status: "active" | "suspended" | "deleted"
      autoplay_mode: "always" | "wifi" | "never"
      catalog_lifecycle:
        | "airing"
        | "upcoming"
        | "recent"
        | "classic"
        | "unavailable"
      content_state: "active" | "deleted" | "hidden"
      delivery_status:
        | "queued"
        | "sending"
        | "sent"
        | "failed"
        | "invalid_token"
        | "skipped"
      discussion_kind:
        | "general"
        | "theory"
        | "ending"
        | "character"
        | "scene"
        | "question"
      media_removal_reason:
        | "failed_upload"
        | "orphaned"
        | "stale_catalog"
        | "account_deleted"
        | "retention_purge"
      media_state: "pending" | "attached" | "failed" | "orphaned"
      media_type: "tv" | "movie"
      membership_status: "active" | "pending" | "banned"
      moderation_action_kind:
        | "report_resolved"
        | "report_dismissed"
        | "report_escalated"
        | "content_hidden"
        | "content_restored"
        | "content_removed"
        | "user_suspended"
        | "user_unsuspended"
        | "room_post_hidden"
        | "room_post_restored"
      moderation_target:
        | "post"
        | "comment"
        | "user"
        | "collection"
        | "community"
        | "title"
        | "report"
      notification_group: "social" | "drama" | "mentions" | "system"
      notification_kind:
        | "reaction"
        | "comment"
        | "reply"
        | "follow"
        | "mention"
        | "episode_aired"
        | "episode_live"
        | "drama_trending"
        | "collection_saved"
        | "system"
      post_type:
        | "post"
        | "reaction"
        | "discussion"
        | "review"
        | "recommendation"
        | "short"
      profile_role: "member" | "moderator" | "admin" | "ceo"
      protection_level: "strict" | "balanced" | "off"
      push_platform: "ios" | "android" | "web"
      reaction_kind:
        | "loved"
        | "cried"
        | "screamed"
        | "swooned"
        | "laughed"
        | "furious"
      report_status: "open" | "reviewing" | "resolved" | "dismissed"
      share_channel: "link" | "inapp" | "system"
      spoiler_level: "none" | "episode" | "season" | "ending"
      title_status: "upcoming" | "airing" | "completed" | "canceled"
      visibility: "public" | "private"
      watch_status: "want" | "watching" | "completed" | "dropped"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      account_status: ["active", "suspended", "deleted"],
      autoplay_mode: ["always", "wifi", "never"],
      catalog_lifecycle: [
        "airing",
        "upcoming",
        "recent",
        "classic",
        "unavailable",
      ],
      content_state: ["active", "deleted", "hidden"],
      delivery_status: [
        "queued",
        "sending",
        "sent",
        "failed",
        "invalid_token",
        "skipped",
      ],
      discussion_kind: [
        "general",
        "theory",
        "ending",
        "character",
        "scene",
        "question",
      ],
      media_removal_reason: [
        "failed_upload",
        "orphaned",
        "stale_catalog",
        "account_deleted",
        "retention_purge",
      ],
      media_state: ["pending", "attached", "failed", "orphaned"],
      media_type: ["tv", "movie"],
      membership_status: ["active", "pending", "banned"],
      moderation_action_kind: [
        "report_resolved",
        "report_dismissed",
        "report_escalated",
        "content_hidden",
        "content_restored",
        "content_removed",
        "user_suspended",
        "user_unsuspended",
        "room_post_hidden",
        "room_post_restored",
      ],
      moderation_target: [
        "post",
        "comment",
        "user",
        "collection",
        "community",
        "title",
        "report",
      ],
      notification_group: ["social", "drama", "mentions", "system"],
      notification_kind: [
        "reaction",
        "comment",
        "reply",
        "follow",
        "mention",
        "episode_aired",
        "episode_live",
        "drama_trending",
        "collection_saved",
        "system",
      ],
      post_type: [
        "post",
        "reaction",
        "discussion",
        "review",
        "recommendation",
        "short",
      ],
      profile_role: ["member", "moderator", "admin", "ceo"],
      protection_level: ["strict", "balanced", "off"],
      push_platform: ["ios", "android", "web"],
      reaction_kind: [
        "loved",
        "cried",
        "screamed",
        "swooned",
        "laughed",
        "furious",
      ],
      report_status: ["open", "reviewing", "resolved", "dismissed"],
      share_channel: ["link", "inapp", "system"],
      spoiler_level: ["none", "episode", "season", "ending"],
      title_status: ["upcoming", "airing", "completed", "canceled"],
      visibility: ["public", "private"],
      watch_status: ["want", "watching", "completed", "dropped"],
    },
  },
} as const
