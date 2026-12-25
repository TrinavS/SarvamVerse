defmodule Backend.Chats.Conversation do
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "conversations" do
    # every project gets exactly one chat
    belongs_to(:project, Backend.Projects.Project)

    # the members of the project are the members of the chat
    has_many(:members, through: [:project, :memberships, :user])

    timestamps(type: :utc_datetime)
  end
end
