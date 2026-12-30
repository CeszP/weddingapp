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
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      attachments: {
        Row: {
          created_at: string
          id: string
          item_id: string
          kind: string
          mime: string | null
          name: string
          note: string | null
          path: string
          payment_id: string | null
          size: number | null
          uploaded_by: string | null
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_id: string
          kind?: string
          mime?: string | null
          name: string
          note?: string | null
          path: string
          payment_id?: string | null
          size?: number | null
          uploaded_by?: string | null
          wedding_id: string
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string
          kind?: string
          mime?: string | null
          name?: string
          note?: string | null
          path?: string
          payment_id?: string | null
          size?: number | null
          uploaded_by?: string | null
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attachments_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "budget_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_totals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_customers: {
        Row: {
          created_at: string
          stripe_customer_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          stripe_customer_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          stripe_customer_id?: string
          user_id?: string
        }
        Relationships: []
      }
      budget_items: {
        Row: {
          amount: number | null
          booking_ref: string | null
          category: string | null
          concept: string
          covered_amount: number
          covered_by: string | null
          from_planner: boolean
          id: string
          min_guests: number | null
          notes: string | null
          owner: string
          package_name: string | null
          pricing_model: string
          scope: string
          service_date: string | null
          settle_days_before_event: number | null
          share_amounts: boolean
          vendor: string | null
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          booking_ref?: string | null
          category?: string | null
          concept: string
          covered_amount?: number
          covered_by?: string | null
          from_planner?: boolean
          id?: string
          min_guests?: number | null
          notes?: string | null
          owner?: string
          package_name?: string | null
          pricing_model?: string
          scope?: string
          service_date?: string | null
          settle_days_before_event?: number | null
          share_amounts?: boolean
          vendor?: string | null
          wedding_id: string
        }
        Update: {
          amount?: number | null
          booking_ref?: string | null
          category?: string | null
          concept?: string
          covered_amount?: number
          covered_by?: string | null
          from_planner?: boolean
          id?: string
          min_guests?: number | null
          notes?: string | null
          owner?: string
          package_name?: string | null
          pricing_model?: string
          scope?: string
          service_date?: string | null
          settle_days_before_event?: number | null
          share_amounts?: boolean
          vendor?: string | null
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_items_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      change_requests: {
        Row: {
          before: Json | null
          changes: NonNullable<Json>
          created_at: string
          id: string
          item_id: string | null
          kind: string
          message: string | null
          requested_by: string | null
          resolved_at: string | null
          resolved_by: string | null
          response: string | null
          status: string
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          before?: Json | null
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          item_id?: string | null
          kind: string
          message?: string | null
          requested_by?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          response?: string | null
          status?: string
          wedding_id: string
        }
        Update: {
          before?: Json | null
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          item_id?: string | null
          kind?: string
          message?: string | null
          requested_by?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          response?: string | null
          status?: string
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "change_requests_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "budget_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_requests_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_totals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_requests_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      day_guests: {
        Row: {
          created_at: string
          guest_key: string
          name: string
          name_key: string | null
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guest_key: string
          name: string
          name_key?: never
          wedding_id: string
        }
        Update: {
          created_at?: string
          guest_key?: string
          name?: string
          name_key?: never
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "day_guests_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_groups: {
        Row: {
          attending_count: number
          category: string | null
          created_at: string
          id: string
          name: string
          notes: string | null
          passes: number
          phone: string | null
          rsvp_at: string | null
          rsvp_changed_at: string | null
          rsvp_message: string | null
          rsvp_status: string
          sent_at: string | null
          table_id: string | null
          token: string
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          attending_count?: number
          category?: string | null
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          passes?: number
          phone?: string | null
          rsvp_at?: string | null
          rsvp_changed_at?: string | null
          rsvp_message?: string | null
          rsvp_status?: string
          sent_at?: string | null
          table_id?: string | null
          token?: string
          wedding_id: string
        }
        Update: {
          attending_count?: number
          category?: string | null
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          passes?: number
          phone?: string | null
          rsvp_at?: string | null
          rsvp_changed_at?: string | null
          rsvp_message?: string | null
          rsvp_status?: string
          sent_at?: string | null
          table_id?: string | null
          token?: string
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_groups_table_fk"
            columns: ["wedding_id", "table_id"]
            isOneToOne: false
            referencedRelation: "seating_tables"
            referencedColumns: ["wedding_id", "id"]
          },
          {
            foreignKeyName: "guest_groups_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      guests: {
        Row: {
          attending: boolean | null
          dietary_notes: string | null
          group_id: string
          id: string
          menu_option_id: string | null
          name: string
          position: number
          table_id: string | null
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          attending?: boolean | null
          dietary_notes?: string | null
          group_id: string
          id?: string
          menu_option_id?: string | null
          name: string
          position?: number
          table_id?: string | null
          wedding_id: string
        }
        Update: {
          attending?: boolean | null
          dietary_notes?: string | null
          group_id?: string
          id?: string
          menu_option_id?: string | null
          name?: string
          position?: number
          table_id?: string | null
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guests_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "guest_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guests_menu_fk"
            columns: ["wedding_id", "menu_option_id"]
            isOneToOne: false
            referencedRelation: "menu_options"
            referencedColumns: ["wedding_id", "id"]
          },
          {
            foreignKeyName: "guests_table_fk"
            columns: ["wedding_id", "table_id"]
            isOneToOne: false
            referencedRelation: "seating_tables"
            referencedColumns: ["wedding_id", "id"]
          },
          {
            foreignKeyName: "guests_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      honeymoon_tasks: {
        Row: {
          created_at: string
          done_at: string | null
          due_date: string | null
          id: string
          position: number
          title: string
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done_at?: string | null
          due_date?: string | null
          id?: string
          position?: number
          title: string
          wedding_id: string
        }
        Update: {
          created_at?: string
          done_at?: string | null
          due_date?: string | null
          id?: string
          position?: number
          title?: string
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "honeymoon_tasks_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      invitation_details: {
        Row: {
          ceremony_address: string | null
          ceremony_map_url: string | null
          ceremony_name: string | null
          ceremony_time: string | null
          cover_path: string | null
          design: NonNullable<Json>
          dress_code: string | null
          gallery: NonNullable<Json>
          gifts: NonNullable<Json>
          gifts_note: string | null
          hashtag: string | null
          itinerary: NonNullable<Json>
          message: string | null
          reception_address: string | null
          reception_map_url: string | null
          reception_name: string | null
          reception_time: string | null
          rsvp_deadline: string | null
          template: string
          updated_at: string
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          ceremony_address?: string | null
          ceremony_map_url?: string | null
          ceremony_name?: string | null
          ceremony_time?: string | null
          cover_path?: string | null
          design?: NonNullable<Json>
          dress_code?: string | null
          gallery?: NonNullable<Json>
          gifts?: NonNullable<Json>
          gifts_note?: string | null
          hashtag?: string | null
          itinerary?: NonNullable<Json>
          message?: string | null
          reception_address?: string | null
          reception_map_url?: string | null
          reception_name?: string | null
          reception_time?: string | null
          rsvp_deadline?: string | null
          template?: string
          updated_at?: string
          wedding_id: string
        }
        Update: {
          ceremony_address?: string | null
          ceremony_map_url?: string | null
          ceremony_name?: string | null
          ceremony_time?: string | null
          cover_path?: string | null
          design?: NonNullable<Json>
          dress_code?: string | null
          gallery?: NonNullable<Json>
          gifts?: NonNullable<Json>
          gifts_note?: string | null
          hashtag?: string | null
          itinerary?: NonNullable<Json>
          message?: string | null
          reception_address?: string | null
          reception_map_url?: string | null
          reception_name?: string | null
          reception_time?: string | null
          rsvp_deadline?: string | null
          template?: string
          updated_at?: string
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitation_details_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: true
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_options: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          position: number
          price: number | null
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          position?: number
          price?: number | null
          wedding_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          position?: number
          price?: number | null
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_options_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          account_payment_id: string | null
          amount: number
          due_date: string | null
          id: string
          item_id: string
          kind: string
          method: string | null
          notes: string | null
          paid_by: string | null
          paid_on: string | null
          payer_type: string
          receipt_url: string | null
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          account_payment_id?: string | null
          amount: number
          due_date?: string | null
          id?: string
          item_id: string
          kind?: string
          method?: string | null
          notes?: string | null
          paid_by?: string | null
          paid_on?: string | null
          payer_type?: string
          receipt_url?: string | null
          wedding_id: string
        }
        Update: {
          account_payment_id?: string | null
          amount?: number
          due_date?: string | null
          id?: string
          item_id?: string
          kind?: string
          method?: string | null
          notes?: string | null
          paid_by?: string | null
          paid_on?: string | null
          payer_type?: string
          receipt_url?: string | null
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "budget_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "item_totals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      planner_item_costs: {
        Row: {
          internal_cost: number | null
          item_id: string
          updated_at: string
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          internal_cost?: number | null
          item_id: string
          updated_at?: string
          wedding_id: string
        }
        Update: {
          internal_cost?: number | null
          item_id?: string
          updated_at?: string
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planner_item_costs_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: true
            referencedRelation: "budget_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_item_costs_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: true
            referencedRelation: "item_totals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planner_item_costs_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      planner_package_dishes: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          package_id: string
          position: number
          price: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          package_id: string
          position?: number
          price?: number | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          package_id?: string
          position?: number
          price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "planner_package_dishes_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "planner_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      planner_package_items: {
        Row: {
          amount: number
          category: string | null
          concept: string
          couple_pays: boolean
          id: string
          internal_cost: number | null
          notes: string | null
          package_id: string
          position: number
          pricing_model: string
          settle_days_before_event: number | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string | null
          concept: string
          couple_pays?: boolean
          id?: string
          internal_cost?: number | null
          notes?: string | null
          package_id: string
          position?: number
          pricing_model?: string
          settle_days_before_event?: number | null
        }
        Update: {
          amount?: number
          category?: string | null
          concept?: string
          couple_pays?: boolean
          id?: string
          internal_cost?: number | null
          notes?: string | null
          package_id?: string
          position?: number
          pricing_model?: string
          settle_days_before_event?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "planner_package_items_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "planner_packages"
            referencedColumns: ["id"]
          },
        ]
      }
      planner_packages: {
        Row: {
          created_at: string
          description: string | null
          id: string
          min_guests: number | null
          name: string
          planner_id: string
          position: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          min_guests?: number | null
          name: string
          planner_id?: string
          position?: number
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          min_guests?: number | null
          name?: string
          planner_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "planner_packages_planner_id_fkey"
            columns: ["planner_id"]
            isOneToOne: false
            referencedRelation: "planner_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      planner_profiles: {
        Row: {
          business_name: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          business_name: string
          created_at?: string
          user_id?: string
        }
        Update: {
          business_name?: string
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      planner_subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          current_period_end: string | null
          status: string
          stripe_subscription_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          current_period_end?: string | null
          status: string
          stripe_subscription_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean
          current_period_end?: string | null
          status?: string
          stripe_subscription_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      rsvp_history: {
        Row: {
          created_at: string
          group_id: string
          id: string
          snapshot: NonNullable<Json>
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          snapshot: NonNullable<Json>
          wedding_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          snapshot?: NonNullable<Json>
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rsvp_history_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "guest_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rsvp_history_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      seating_tables: {
        Row: {
          created_at: string
          id: string
          name: string
          position: number
          seats: number
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          position?: number
          seats?: number
          wedding_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          position?: number
          seats?: number
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seating_tables_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      spy_assignments: {
        Row: {
          created_at: string
          guest_key: string
          id: string
          mission_id: string
          photo_id: string | null
          status: string
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guest_key: string
          id?: string
          mission_id: string
          photo_id?: string | null
          status?: string
          wedding_id: string
        }
        Update: {
          created_at?: string
          guest_key?: string
          id?: string
          mission_id?: string
          photo_id?: string | null
          status?: string
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "spy_assignments_mission_id_fkey"
            columns: ["mission_id"]
            isOneToOne: false
            referencedRelation: "spy_missions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spy_assignments_photo_id_fkey"
            columns: ["photo_id"]
            isOneToOne: false
            referencedRelation: "wedding_photos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spy_assignments_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      spy_missions: {
        Row: {
          active: boolean
          created_at: string
          id: string
          points: number
          text: string
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          points?: number
          text: string
          wedding_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          points?: number
          text?: string
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "spy_missions_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_credits: {
        Row: {
          amount: number
          created_at: string
          id: string
          method: string | null
          paid_on: string
          receipt_mime: string | null
          receipt_name: string | null
          receipt_path: string | null
          remaining: number
          request_id: string | null
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          method?: string | null
          paid_on?: string
          receipt_mime?: string | null
          receipt_name?: string | null
          receipt_path?: string | null
          remaining: number
          request_id?: string | null
          wedding_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          method?: string | null
          paid_on?: string
          receipt_mime?: string | null
          receipt_name?: string | null
          receipt_path?: string | null
          remaining?: number
          request_id?: string | null
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wedding_credits_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "change_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wedding_credits_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          created_by: string
          expires_at: string
          id: string
          role: string
          token: string
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          role?: string
          token?: string
          wedding_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          role?: string
          token?: string
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wedding_invites_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_locks: {
        Row: {
          area: string
          lock_date: string
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          area: string
          lock_date: string
          wedding_id: string
        }
        Update: {
          area?: string
          lock_date?: string
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wedding_locks_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_members: {
        Row: {
          role: string
          user_id: string
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          role?: string
          user_id: string
          wedding_id: string
        }
        Update: {
          role?: string
          user_id?: string
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wedding_members_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_photos: {
        Row: {
          created_at: string
          guest_key: string
          guest_name: string
          height: number | null
          id: string
          mission_id: string | null
          path: string
          removed: boolean
          wedding_id: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guest_key: string
          guest_name: string
          height?: number | null
          id?: string
          mission_id?: string | null
          path: string
          removed?: boolean
          wedding_id: string
          width?: number | null
        }
        Update: {
          created_at?: string
          guest_key?: string
          guest_name?: string
          height?: number | null
          id?: string
          mission_id?: string | null
          path?: string
          removed?: boolean
          wedding_id?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "wedding_photos_mission_id_fkey"
            columns: ["mission_id"]
            isOneToOne: false
            referencedRelation: "spy_missions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wedding_photos_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_private: {
        Row: {
          honeymoon_budget: number | null
          honeymoon_destination: string | null
          honeymoon_end: string | null
          honeymoon_start: string | null
          share_budget: boolean
          total_budget: number | null
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          honeymoon_budget?: number | null
          honeymoon_destination?: string | null
          honeymoon_end?: string | null
          honeymoon_start?: string | null
          share_budget?: boolean
          total_budget?: number | null
          wedding_id: string
        }
        Update: {
          honeymoon_budget?: number | null
          honeymoon_destination?: string | null
          honeymoon_end?: string | null
          honeymoon_start?: string | null
          share_budget?: boolean
          total_budget?: number | null
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wedding_private_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: true
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_purchases: {
        Row: {
          amount: number
          created_at: string
          currency: string
          purchased_by: string | null
          stripe_session_id: string
          wedding_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency: string
          purchased_by?: string | null
          stripe_session_id: string
          wedding_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          purchased_by?: string | null
          stripe_session_id?: string
          wedding_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wedding_purchases_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: true
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
      weddings: {
        Row: {
          created_at: string | null
          created_by: string
          currency: string
          day_open: boolean
          day_token: string | null
          event_date: string | null
          guest_basis: string
          guest_estimate: number | null
          guest_manual: number | null
          guests_choose_menu: boolean
          id: string
          menu_budget_item_id: string | null
          name: string
          planner_id: string | null
          spy_open: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string
          currency?: string
          day_open?: boolean
          day_token?: string | null
          event_date?: string | null
          guest_basis?: string
          guest_estimate?: number | null
          guest_manual?: number | null
          guests_choose_menu?: boolean
          id?: string
          menu_budget_item_id?: string | null
          name: string
          planner_id?: string | null
          spy_open?: boolean
        }
        Update: {
          created_at?: string | null
          created_by?: string
          currency?: string
          day_open?: boolean
          day_token?: string | null
          event_date?: string | null
          guest_basis?: string
          guest_estimate?: number | null
          guest_manual?: number | null
          guests_choose_menu?: boolean
          id?: string
          menu_budget_item_id?: string | null
          name?: string
          planner_id?: string | null
          spy_open?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "weddings_menu_budget_item_fk"
            columns: ["id", "menu_budget_item_id"]
            isOneToOne: false
            referencedRelation: "budget_items"
            referencedColumns: ["wedding_id", "id"]
          },
          {
            foreignKeyName: "weddings_menu_budget_item_fk"
            columns: ["id", "menu_budget_item_id"]
            isOneToOne: false
            referencedRelation: "item_totals"
            referencedColumns: ["wedding_id", "id"]
          },
        ]
      }
    }
    Views: {
      item_totals: {
        Row: {
          category: string | null
          concept: string | null
          couple_share: number | null
          covered: number | null
          covered_by: string | null
          id: string | null
          paid: number | null
          paid_by_couple: number | null
          paid_by_third_party: number | null
          scope: string | null
          total: number | null
          wedding_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "budget_items_wedding_id_fkey"
            columns: ["wedding_id"]
            isOneToOne: false
            referencedRelation: "weddings"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_wedding_invite: { Args: { p_token: string }; Returns: string }
      add_day_photo: {
        Args: {
          p_guest_key: string
          p_guest_name: string
          p_height?: number
          p_mission?: string
          p_path: string
          p_token: string
          p_width?: number
        }
        Returns: string
      }
      add_default_honeymoon_tasks: { Args: { w: string }; Returns: undefined }
      allocate_to_planner_items: {
        Args: {
          p_allocation: Json
          p_amount: number
          p_items: string[]
          p_method: string
          p_mode: string
          p_paid_on: string
          p_wedding: string
        }
        Returns: number
      }
      apply_account_payment: {
        Args: {
          p_amount: number
          p_items: string[]
          p_method?: string
          p_paid_on: string
          p_wedding: string
        }
        Returns: string
      }
      apply_package: {
        Args: { p_package: string; p_replace?: string[]; p_wedding: string }
        Returns: number
      }
      apply_wedding_credit: {
        Args: { p_allocation?: Json; p_credit: string; p_mode: string }
        Returns: number
      }
      can_add_client_wedding: { Args: { u: string }; Returns: boolean }
      can_manage: { Args: { w: string }; Returns: boolean }
      cancel_change_request: { Args: { p_id: string }; Returns: undefined }
      check_area_lock: {
        Args: { p_area: string; w: string }
        Returns: undefined
      }
      couple_items_overview: {
        Args: { w: string }
        Returns: {
          category: string
          concept: string
          id: string
          service_date: string
          vendor: string
        }[]
      }
      create_wedding_invite: {
        Args: { p_role?: string; w: string }
        Returns: string
      }
      day_info: { Args: { p_token: string }; Returns: Json }
      day_name_key: { Args: { p: string }; Returns: string }
      day_notify: { Args: { w: string; what: string }; Returns: undefined }
      day_photo_member: { Args: { p: string }; Returns: boolean }
      day_photo_removed: { Args: { p: string }; Returns: boolean }
      day_photos: {
        Args: { p_guest_key: string; p_token: string }
        Returns: {
          created_at: string
          guest_name: string
          height: number
          id: string
          mine: boolean
          mission: string
          path: string
          width: number
        }[]
      }
      day_upload_ok: { Args: { t: string }; Returns: boolean }
      doc_item_id: { Args: { p_name: string }; Returns: string }
      duplicate_package: {
        Args: { p_name: string; p_package: string }
        Returns: string
      }
      get_invitation: { Args: { p_token: string }; Returns: Json }
      has_active_subscription: { Args: { u: string }; Returns: boolean }
      has_couple: { Args: { w: string }; Returns: boolean }
      has_members: { Args: { w: string }; Returns: boolean }
      invitation_premium_features: {
        Args: { p_design: Json; p_gallery: Json; p_template: string }
        Returns: string[]
      }
      invite_info: {
        Args: { p_token: string }
        Returns: {
          planner_name: string
          role: string
          status: string
          wedding_id: string
          wedding_name: string
        }[]
      }
      is_couple: { Args: { w: string }; Returns: boolean }
      is_locked: { Args: { p_area: string; w: string }; Returns: boolean }
      is_member: { Args: { w: string }; Returns: boolean }
      is_planner: { Args: { w: string }; Returns: boolean }
      is_premium: { Args: { w: string }; Returns: boolean }
      item_access: { Args: { item: string }; Returns: string }
      join_day_guest: {
        Args: { p_guest_key: string; p_name: string; p_token: string }
        Returns: undefined
      }
      plan_account_payment: {
        Args: { p_amount?: number; p_items: string[]; p_wedding: string }
        Returns: Json
      }
      planner_abono: {
        Args: {
          p_amount: number
          p_items: string[]
          p_method: string
          p_mode: string
          p_paid_on: string
          p_wedding: string
        }
        Returns: number
      }
      planner_quota: { Args: Record<PropertyKey, never>; Returns: Json }
      remove_day_photo: {
        Args: { p_guest_key: string; p_id: string }
        Returns: string
      }
      rename_day_guest: {
        Args: { p_guest_key: string; p_name: string; p_token: string }
        Returns: undefined
      }
      reset_day_token: { Args: { p_wedding: string }; Returns: string }
      resolve_account_payment: {
        Args: {
          p_allocation?: Json
          p_id: string
          p_mode: string
          p_response?: string
        }
        Returns: number
      }
      resolve_change_request: {
        Args: { p_approve: boolean; p_id: string; p_response?: string }
        Returns: undefined
      }
      rsvp_snapshot: {
        Args: {
          p_count: number
          p_group: string
          p_message: string
          p_status: string
        }
        Returns: Json
      }
      set_day_open: {
        Args: { p_open: boolean; p_wedding: string }
        Returns: string
      }
      set_guest_basis: {
        Args: { basis: string; manual?: number; w: string }
        Returns: number
      }
      set_spy_open: {
        Args: { p_open: boolean; p_wedding: string }
        Returns: undefined
      }
      shared_budget: { Args: { w: string }; Returns: number }
      spy_ranking: {
        Args: { p_wedding: string }
        Returns: {
          guest_key: string
          guest_name: string
          missions: number
          points: number
          reached: string
        }[]
      }
      spy_scores: {
        Args: { p_wedding: string }
        Returns: {
          guest_key: string
          guest_name: string
          missions: number
          points: number
          reached: string
        }[]
      }
      spy_seed_missions: { Args: { p_wedding: string }; Returns: undefined }
      spy_state: {
        Args: { p_guest_key: string; p_skip?: boolean; p_token: string }
        Returns: Json
      }
      spy_wedding: { Args: { p_token: string }; Returns: string }
      submit_rsvp: {
        Args: { p_guests: Json; p_message: string; p_token: string }
        Returns: undefined
      }
      wedding_guest_count: {
        Args: { basis: string; w: string }
        Returns: number
      }
      wedding_people: {
        Args: { w: string }
        Returns: {
          email: string
          is_creator: boolean
          role: string
          user_id: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
