defmodule Backend.Accounts.User do
  use Ecto.Schema
  import Ecto.Changeset

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "users" do
    field(:username, :string)
    field(:email, :string)
    field(:password_hash, :string, redact: true)

    field(:display_name, :string)
    field(:bio, :string)

    timestamps(type: :utc_datetime)
  end

  def changeset(user, attrs) do
    user
    |> cast(attrs, [
      :username,
      :email,
      :password_hash,
      :display_name,
      :bio
    ])
    |> validate_required([:username, :email, :password_hash])
    |> validate_format(:email, ~r/^[^\s]+@[^\s]+$/)
    |> validate_length(:username, min: 3, max: 30)
    |> unique_constraint(:username)
    |> unique_constraint(:email)
  end
end
