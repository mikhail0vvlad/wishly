"""Exercise simultaneous transactions against a local database with the migration applied."""

import os
import subprocess
import time
import uuid


PSQL = ["psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"]
OWNER, GUEST_A, GUEST_B, LIST, GIFT = [uuid.uuid4() for _ in range(5)]


def sql(statement):
    return subprocess.check_output(PSQL + ["-c", statement], text=True, timeout=10).strip()


def as_user(user_id, statement):
    return f'''
        set local role authenticated;
        set local request.jwt.claims = '{{"sub":"{user_id}","is_anonymous":false}}';
        {statement}
    '''


def race(first_statement, second_statement, expected_error):
    contender_name = f"wishly-race-{GIFT}"
    with subprocess.Popen(
        PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True
    ) as first:
        try:
            first.stdin.write(f"begin; set local statement_timeout = '8s'; {first_statement}\n")
            first.stdin.write("\\echo transaction-ready\n")
            first.stdin.flush()
            assert first.stdout.readline().strip() == "transaction-ready"

            with subprocess.Popen(
                PSQL + ["-c", f"set statement_timeout = '8s'; {second_statement}"],
                env={**os.environ, "PGAPPNAME": contender_name},
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            ) as second:
                try:
                    deadline = time.monotonic() + 5
                    while time.monotonic() < deadline:
                        if sql(f"""
                            select exists (
                                select 1 from pg_stat_activity where application_name = '{contender_name}'
                                and cardinality(pg_blocking_pids(pid)) > 0
                            )
                        """) == "t":
                            break
                        assert second.poll() is None, "Contender finished without waiting for the lock"
                        time.sleep(0.05)
                    else:
                        raise AssertionError("Contender did not wait for the lock")

                    first.stdin.write("commit;\n\\q\n")
                    first.stdin.flush()
                    assert first.wait(timeout=10) == 0
                    _, error = second.communicate(timeout=10)
                    assert second.returncode == 1 and expected_error in error, error
                finally:
                    if second.poll() is None:
                        second.kill()
        finally:
            if first.poll() is None:
                first.kill()


def status(user_id):
    return sql(as_user(user_id, f"select status from public.reservation_status('{LIST}');"))


def main():
    sql(f"""
        insert into auth.users (id) values ('{OWNER}'), ('{GUEST_A}'), ('{GUEST_B}');
        insert into public.wishlists (id, owner_id, title, is_public) values ('{LIST}', '{OWNER}', 'Race', true);
        insert into public.gifts (id, wishlist_id, title) values ('{GIFT}', '{LIST}', 'Race');
    """)
    try:
        reserve = f"select public.reserve_gift('{GIFT}');"
        # Suppress the void SQL result so the first process announces transaction readiness.
        first = as_user(GUEST_A, f"do $$ begin perform public.reserve_gift('{GIFT}'); end $$;")
        race(first, as_user(GUEST_B, reserve), "23505: Gift already reserved")
        assert status(GUEST_A) == "mine"
        assert status(GUEST_B) == "taken"
        assert status(OWNER) == ""
        assert sql(f"select count(*) from wishly_private.reservations where gift_id = '{GIFT}'") == "1"
        assert sql(as_user(GUEST_A, "select gift_id from public.my_reservations();")) == str(GIFT)
        assert sql(as_user(GUEST_B, "select gift_id from public.my_reservations();")) == ""
        assert sql(f"set local role anon; select status from public.reservation_status('{LIST}');") == "taken"

        sql(as_user(GUEST_A, f"select public.cancel_reservation('{GIFT}');"))
        make_private = as_user(OWNER, f"update public.wishlists set is_public = false where id = '{LIST}';")
        race(make_private, as_user(GUEST_B, reserve), "42501: Reservation unavailable")
        assert sql(f"select count(*) from wishly_private.reservations where gift_id = '{GIFT}'") == "0"
        print("Wishly concurrency checks passed (reserve vs reserve and privacy change vs reserve)")
    finally:
        sql(f"delete from auth.users where id in ('{OWNER}', '{GUEST_A}', '{GUEST_B}');")


if __name__ == "__main__":
    main()
