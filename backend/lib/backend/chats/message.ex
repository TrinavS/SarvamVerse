defmodule Backend.Chats.Message do
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}

  schema "messages" do
    field(:message, :string)
    field(:time, :utc_datetime)

    belongs_to(:conversation, Backend.Chats.Conversation,
      foreign_key: :convo_id,
      type: :binary_id
    )

    belongs_to(:sender, Backend.Accounts.User,
      foreign_key: :sender_id,
      type: :binary_id
    )

    timestamps(type: :utc_datetime_usec)
  end
end
